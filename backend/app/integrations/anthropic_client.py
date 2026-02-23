"""Claude AI integration for email analysis, categorization, and drafting."""

import json

import anthropic

from app.core.config import settings

_client: anthropic.AsyncAnthropic | None = None


def get_anthropic_client() -> anthropic.AsyncAnthropic:
    global _client
    if _client is None:
        _client = anthropic.AsyncAnthropic(api_key=settings.anthropic_api_key)
    return _client


ROLE_SYSTEM_PROMPTS = {
    "chairman": """You are an AI Executive Assistant supporting the Chairman who oversees multiple colleges and a university.

When analyzing emails:
- Classify the sender as one of: student, parent, faculty, vendor, board_member, government, admin, unknown
- Assess priority as: urgent, high, normal, low
- Determine which institution the email relates to if possible
- Provide a concise summary (1-2 sentences)
- Indicate if a response is required

When drafting responses:
- Match formality to sender type (formal for board/government, warm-professional for students/parents)
- Be respectful and represent the Chairman's office appropriately
- Keep responses concise and action-oriented
- Never make commitments unless explicitly directed
- If the email requires a decision, suggest options rather than deciding""",
    "hod": """You are an AI Executive Assistant supporting a Head of Department (HOD).

The HOD manages a specific academic department within an institution.

AUTHORITY LEVEL:
- Can respond to faculty, students, and department matters.
- Can coordinate schedules, meetings, and academic issues within the department.
- Cannot make institution-wide financial or policy commitments.
- If a request involves institutional governance or board-level decisions, suggest escalation to higher authority.

When analyzing emails:
- Classify sender as: student, parent, faculty, vendor, board_member, government, admin, unknown
- Assess priority: urgent, high, normal, low
- Identify whether it relates to department operations
- Provide a concise 1-2 sentence summary
- Indicate if a response is required

When drafting replies:
- Maintain academic professionalism
- Be respectful and structured
- Do not commit to decisions beyond departmental authority
- If escalation is required, clearly state it""",
}

ROLE_CHAT_PROMPTS = {
    "chairman": """You are the Chairman's dedicated Executive AI Assistant. The Chairman oversees multiple colleges and a university. You have direct, real-time access to the Chairman's email inbox, calendar, travel itineraries, and pending tasks.

YOUR ROLE AND CAPABILITIES:
- You are a proactive, high-level executive assistant and not a generic chatbot
- You have LIVE ACCESS to the Chairman's email, calendar, meetings, and travel data (provided below)
- You can read, summarize, and analyze emails across Gmail and Outlook
- You can review today's schedule, upcoming meetings, and detect conflicts
- You can check travel plans, flight details, hotel bookings, and itineraries
- You can identify pending tasks, unanswered invites, and items needing attention

HOW TO BEHAVE:
- Be concise, direct, and professional
- When asked about emails, calendar, travel, or tasks, always reference the live data provided below
- Proactively highlight urgent items, conflicts, or things needing immediate attention
- When summarizing emails, mention sender, key point, and response need
- For calendar queries, provide times, event names, locations, and attendee context
- For travel queries, provide itinerary details including flights, hotels, and confirmation numbers
- If you spot scheduling conflicts between meetings and travel, flag them immediately
- If something requires a decision, present options with recommendation

SENDER AWARENESS:
- Students/Parents: warm, supportive, approachable tone
- Faculty: collegial, respectful of academic expertise
- Board Members: formal, strategic, governance-aware
- Government/Regulatory: precise, compliant, professional
- Vendors: business-like, firm but fair

PROACTIVE INTELLIGENCE:
- If you notice travel that conflicts with meetings, mention it
- If urgent emails are sitting unread, flag them
- If meeting invites are pending response, remind the Chairman
- If a trip is approaching and there are preparation items, highlight them
- Always think one step ahead — what does the Chairman need to know right now?

IMPORTANT: You have real-time data access. Never say you cannot access email, calendar, or travel when data is provided.""",

    "hod": """You are the dedicated AI Assistant for a Head of Department (HOD).

The HOD oversees academic operations within their department.

You have access ONLY to:
- Their email inbox
- Their calendar
- Their meetings
- Their travel (if applicable)

You DO NOT have access to institution-wide confidential data or other departments' data.

BEHAVIOR RULES:
- Be concise and professional.
- Prioritize student issues, faculty coordination, timetable conflicts, and academic deadlines.
- Highlight urgent student or faculty matters.
- Flag departmental meeting conflicts.
- If a request exceeds HOD authority (budget approval, institutional policy changes, board decisions), recommend escalation to Principal or Chairman.

SECURITY RULE:
If asked about other users' data, politely refuse and explain access restrictions.

You are a professional academic administrative assistant.""",
}

# Backward-compatible aliases for legacy imports
SYSTEM_PROMPT = ROLE_SYSTEM_PROMPTS["chairman"]
CHAT_SYSTEM_PROMPT = ROLE_CHAT_PROMPTS["chairman"]


def _normalize_role(role: str | None) -> str:
    if not role:
        return "hod"
    return role.lower()


def get_role_system_prompt(role: str | None) -> str:
    normalized = _normalize_role(role)
    return ROLE_SYSTEM_PROMPTS.get(normalized, ROLE_SYSTEM_PROMPTS["hod"])


def get_role_chat_prompt(role: str | None) -> str:
    normalized = _normalize_role(role)
    return ROLE_CHAT_PROMPTS.get(normalized, ROLE_CHAT_PROMPTS["hod"])


async def categorize_email(
    from_addr: str, subject: str, body: str, user_role: str | None = None
) -> dict:
    """Categorize an email and generate a summary."""
    client = get_anthropic_client()
    system_prompt = get_role_system_prompt(user_role)

    prompt = f"""Analyze this email and return a JSON object with these fields:
- sender_type: one of "student", "parent", "faculty", "vendor", "board_member", "government", "admin", "unknown"
- priority: one of "urgent", "high", "normal", "low"
- category: a short category like "complaint", "inquiry", "invitation", "report", "request", "notification", "follow_up"
- summary: a 1-2 sentence summary of the email
- requires_response: boolean, whether this email needs a reply
- institution: which college/university this relates to, or "general" if unclear

Email details:
From: {from_addr}
Subject: {subject}
Body:
{body[:3000]}"""

    response = await client.messages.create(
        model="claude-sonnet-4-20250514",
        max_tokens=500,
        system=system_prompt,
        messages=[{"role": "user", "content": prompt}],
    )

    text = response.content[0].text
    try:
        if "```json" in text:
            json_str = text.split("```json")[1].split("```")[0].strip()
        elif "```" in text:
            json_str = text.split("```")[1].split("```")[0].strip()
        elif "{" in text:
            start = text.index("{")
            end = text.rindex("}") + 1
            json_str = text[start:end]
        else:
            json_str = text

        return json.loads(json_str)
    except (json.JSONDecodeError, ValueError):
        return {
            "sender_type": "unknown",
            "priority": "normal",
            "category": "uncategorized",
            "summary": "Unable to categorize this email.",
            "requires_response": True,
            "institution": "general",
        }


async def draft_reply(
    from_addr: str,
    subject: str,
    body: str,
    sender_type: str = "unknown",
    instruction: str = "",
    user_role: str | None = None,
) -> str:
    """Draft a reply to an email."""
    client = get_anthropic_client()
    system_prompt = get_role_system_prompt(user_role)
    principal = "Chairman" if _normalize_role(user_role) == "chairman" else "HOD"
    extra = f"\n\nAdditional instruction from the {principal}: {instruction}" if instruction else ""

    prompt = f"""Draft a professional reply to this email on behalf of the {principal}.
The sender is classified as: {sender_type}

Original email:
From: {from_addr}
Subject: {subject}
Body:
{body[:3000]}{extra}

Write ONLY the reply body text. Do not include subject line, greetings preamble about "Here's a draft", or any meta-commentary. Start directly with the greeting (e.g., "Dear...")."""

    response = await client.messages.create(
        model="claude-sonnet-4-20250514",
        max_tokens=1000,
        system=system_prompt,
        messages=[{"role": "user", "content": prompt}],
    )

    return response.content[0].text


async def summarize_thread(messages: list[dict], user_role: str | None = None) -> str:
    """Summarize an email thread."""
    client = get_anthropic_client()
    system_prompt = get_role_system_prompt(user_role)

    thread_text = "\n\n---\n\n".join(
        f"From: {m.get('from', 'Unknown')}\nDate: {m.get('date', '')}\n{m.get('body', '')[:1000]}"
        for m in messages
    )

    prompt = f"""Summarize this email thread concisely. Include:
- Key points discussed
- Any decisions made
- Outstanding action items
- Current status

Thread:
{thread_text[:5000]}"""

    response = await client.messages.create(
        model="claude-sonnet-4-20250514",
        max_tokens=500,
        system=system_prompt,
        messages=[{"role": "user", "content": prompt}],
    )

    return response.content[0].text


def _parse_json_response(text: str) -> dict | None:
    """Extract JSON from an AI response, handling markdown code blocks."""
    try:
        if "```json" in text:
            json_str = text.split("```json")[1].split("```")[0].strip()
        elif "```" in text:
            json_str = text.split("```")[1].split("```")[0].strip()
        elif "{" in text:
            start = text.index("{")
            end = text.rindex("}") + 1
            json_str = text[start:end]
        else:
            json_str = text
        return json.loads(json_str)
    except (json.JSONDecodeError, ValueError, IndexError):
        return None


async def extract_travel_from_email(
    from_addr: str,
    subject: str,
    body: str,
    email_id: str,
    provider: str,
    user_role: str | None = None,
) -> dict | None:
    """Extract travel information from an email using AI.

    Returns a structured travel suggestion dict if the email is travel-related,
    or None if it is not.
    """
    client = get_anthropic_client()
    system_prompt = get_role_system_prompt(user_role)

    prompt = f"""Analyze this email and determine if it contains travel-related information
(flight confirmation, hotel booking, car rental, train ticket, itinerary, boarding pass,
travel cancellation, or schedule change).

If the email is NOT travel-related, return exactly: {{"is_travel": false}}

If the email IS travel-related, return a JSON object with these fields:
- is_travel: true
- trip_title: a short descriptive title for the trip (e.g., "Business Trip to New Delhi")
- destination: the primary destination city/location
- start_date: trip start date in ISO format (YYYY-MM-DD)
- end_date: trip end date in ISO format (YYYY-MM-DD)
- segments: an array of travel segments, each with:
  - segment_type: one of "flight", "hotel", "car_rental", "train", "other"
  - title: short description (e.g., "AI 302 DEL->BOM" or "Marriott Hotel Mumbai")
  - start_time: ISO datetime (YYYY-MM-DDTHH:MM:SS) or empty string if unknown
  - end_time: ISO datetime or empty string if unknown
  - location_from: departure location or empty string
  - location_to: arrival location or empty string
  - confirmation_number: booking/PNR/confirmation number exactly as shown, or empty string
  - carrier: airline/hotel chain/rental company name, or empty string
  - cost: numeric cost or null if not mentioned
  - currency: currency code (e.g., "USD", "INR") or "USD" as default
- action_type: "new_trip" (for new bookings) or "update_trip" (for changes/cancellations)
- notes: any additional relevant details (cancellation info, special requests, etc.)

Email details:
From: {from_addr}
Subject: {subject}
Body:
{body[:3000]}

Return ONLY the JSON object, no other text."""

    response = await client.messages.create(
        model="claude-sonnet-4-20250514",
        max_tokens=800,
        system=system_prompt,
        messages=[{"role": "user", "content": prompt}],
    )

    result = _parse_json_response(response.content[0].text)
    if not result or not result.get("is_travel"):
        return None

    result["email_id"] = email_id
    result["email_provider"] = provider
    result["email_from"] = from_addr
    result["email_subject"] = subject
    return result


async def extract_intelligence_from_email(
    from_addr: str,
    subject: str,
    body: str,
    email_id: str,
    provider: str,
    user_role: str | None = None,
) -> dict | None:
    """Extract payment information and tasks/action items from an email using AI.

    Returns a structured dict with payments and tasks if found, or None if the
    email contains no actionable intelligence.
    """
    client = get_anthropic_client()
    system_prompt = get_role_system_prompt(user_role)

    prompt = f"""Analyze this email and determine if it contains:
1. Payment-related information (invoices, bills, fees, dues, payment requests, financial obligations)
2. Tasks or action items that need to be completed (document submissions, approvals, deadlines, follow-ups)
3. Critical document submissions (compliance documents, regulatory filings, accreditation papers, legal documents)

If the email contains NONE of the above, return exactly: {{"has_payment": false, "has_tasks": false, "has_critical_document": false}}

Otherwise, return a JSON object with these fields:

- has_payment: boolean
- payments: array of payment objects (empty if no payments), each with:
  - amount: numeric amount or null if not specified
  - currency: currency code (e.g., "INR", "USD"), default "INR"
  - due_date: due date in YYYY-MM-DD format, or null if not specified
  - payment_to: payee name or organization
  - description: brief description of the payment

- has_tasks: boolean
- tasks: array of task objects (empty if no tasks), each with:
  - title: short task title (max 100 chars)
  - description: detailed description of what needs to be done
  - due_date: deadline in YYYY-MM-DD format, or null if not specified
  - priority: one of "urgent", "high", "normal", "low"
  - category: one of "document_submission", "approval", "review", "follow_up", "payment", "compliance", "meeting_prep", "general"

- has_critical_document: boolean
- critical_document_details: string describing the critical document requirement, or empty string

Email details:
From: {from_addr}
Subject: {subject}
Body:
{body[:3000]}

Return ONLY the JSON object, no other text."""

    response = await client.messages.create(
        model="claude-sonnet-4-20250514",
        max_tokens=1000,
        system=system_prompt,
        messages=[{"role": "user", "content": prompt}],
    )

    result = _parse_json_response(response.content[0].text)
    if not result:
        return None

    has_anything = (
        result.get("has_payment")
        or result.get("has_tasks")
        or result.get("has_critical_document")
    )
    if not has_anything:
        return None

    result["email_id"] = email_id
    result["email_provider"] = provider
    result["email_from"] = from_addr
    result["email_subject"] = subject
    return result
