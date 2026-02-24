"""Email intelligence service — scan emails for payments, tasks, and critical documents."""

import logging

from datetime import date, datetime, timezone

from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func, or_

from app.models.user import User
from app.models.email_intelligence import (
    EmailPayment,
    EmailTask,
    PaymentStatus,
    TaskStatus,
    TaskPriority,
)
from app.services.email_service import get_inbox
from app.integrations.anthropic_client import extract_intelligence_from_email

logger = logging.getLogger(__name__)


class IntelligenceServiceError(Exception):
    pass


async def scan_emails_for_intelligence(
    db: AsyncSession,
    user: User,
    page_size: int = 20,
) -> dict:
    """Scan recent emails for payment info, tasks, and critical documents.

    Skips emails that have already been scanned (by email_id).
    Returns a summary of newly extracted items.
    """
    # Fetch recent emails
    inbox = await get_inbox(db, user, page_size=page_size)
    emails = inbox.get("emails", [])
    logger.info(f"Intelligence scan: fetched {len(emails)} emails for user {user.id}")

    if not emails:
        logger.info("No emails to scan")
        return {"payments_found": 0, "tasks_found": 0, "emails_scanned": 0, "skipped": 0}

    # Get already-scanned email IDs to avoid duplicates
    email_ids = [e.get("id", "") for e in emails if e.get("id")]

    existing_payment_ids = set()
    existing_task_ids = set()

    if email_ids:
        result = await db.execute(
            select(EmailPayment.email_id).where(
                EmailPayment.user_id == user.id,
                EmailPayment.email_id.in_(email_ids),
            )
        )
        existing_payment_ids = {row[0] for row in result.all()}

        result = await db.execute(
            select(EmailTask.email_id).where(
                EmailTask.user_id == user.id,
                EmailTask.email_id.in_(email_ids),
            )
        )
        existing_task_ids = {row[0] for row in result.all()}

    already_scanned = existing_payment_ids | existing_task_ids

    payments_found = 0
    tasks_found = 0
    emails_scanned = 0
    skipped = 0

    for email_data in emails:
        eid = email_data.get("id", "")
        if not eid or eid in already_scanned:
            skipped += 1
            continue

        emails_scanned += 1

        try:
            user_role = None
            try:
                user_role = user.role.value if user.role else None
            except Exception:
                pass

            logger.info(
                f"Scanning email {eid}: subject='{email_data.get('subject', '')}' "
                f"from='{email_data.get('from', '')}' body_len={len(email_data.get('body', ''))}"
            )

            intelligence = await extract_intelligence_from_email(
                from_addr=email_data.get("from", ""),
                subject=email_data.get("subject", ""),
                body=email_data.get("body", email_data.get("snippet", "")),
                email_id=eid,
                provider=email_data.get("provider", "google"),
                user_role=user_role,
            )
            logger.info(f"AI result for {eid}: {intelligence}")
        except Exception as exc:
            logger.error(f"AI extraction failed for email {eid}: {exc}", exc_info=True)
            continue

        if not intelligence:
            # Mark as scanned by adding a no-op — we rely on the skip logic above
            already_scanned.add(eid)
            continue

        # Save payments
        for payment_data in intelligence.get("payments", []):
            due = _parse_date(payment_data.get("due_date"))
            status = PaymentStatus.pending
            if due and due < date.today():
                status = PaymentStatus.overdue

            payment = EmailPayment(
                user_id=user.id,
                email_id=eid,
                email_provider=intelligence.get("email_provider", "google"),
                email_subject=intelligence.get("email_subject", ""),
                email_from=intelligence.get("email_from", ""),
                amount=payment_data.get("amount"),
                currency=payment_data.get("currency", "INR"),
                due_date=due,
                payment_to=payment_data.get("payment_to", ""),
                description=payment_data.get("description", ""),
                status=status,
                is_critical_document=intelligence.get("has_critical_document", False),
                critical_document_details=intelligence.get("critical_document_details", ""),
            )
            db.add(payment)
            payments_found += 1

        # Save tasks
        for task_data in intelligence.get("tasks", []):
            due = _parse_date(task_data.get("due_date"))
            priority_str = task_data.get("priority", "normal")
            try:
                priority = TaskPriority(priority_str)
            except ValueError:
                priority = TaskPriority.normal

            task = EmailTask(
                user_id=user.id,
                email_id=eid,
                email_provider=intelligence.get("email_provider", "google"),
                email_subject=intelligence.get("email_subject", ""),
                email_from=intelligence.get("email_from", ""),
                title=task_data.get("title", "Untitled Task")[:500],
                description=task_data.get("description", ""),
                due_date=due,
                priority=priority,
                status=TaskStatus.pending,
                category=task_data.get("category", "general"),
            )
            db.add(task)
            tasks_found += 1

        already_scanned.add(eid)

    await db.commit()

    return {
        "payments_found": payments_found,
        "tasks_found": tasks_found,
        "emails_scanned": emails_scanned,
        "skipped": skipped,
    }


async def get_payments(
    db: AsyncSession,
    user: User,
    status: str | None = None,
) -> list[dict]:
    """Get all email-extracted payments, optionally filtered by status."""
    query = select(EmailPayment).where(EmailPayment.user_id == user.id)

    if status:
        try:
            ps = PaymentStatus(status)
            query = query.where(EmailPayment.status == ps)
        except ValueError:
            pass

    query = query.order_by(EmailPayment.due_date.asc().nullslast(), EmailPayment.created_at.desc())
    result = await db.execute(query)
    payments = result.scalars().all()

    return [_payment_to_dict(p) for p in payments]


async def get_tasks(
    db: AsyncSession,
    user: User,
    status: str | None = None,
) -> list[dict]:
    """Get all email-extracted tasks sorted by due_date ascending."""
    query = select(EmailTask).where(EmailTask.user_id == user.id)

    if status:
        try:
            ts = TaskStatus(status)
            query = query.where(EmailTask.status == ts)
        except ValueError:
            pass

    # Sort by due_date ascending (nearest deadline first), nulls last
    query = query.order_by(EmailTask.due_date.asc().nullslast(), EmailTask.created_at.desc())
    result = await db.execute(query)
    tasks = result.scalars().all()

    return [_task_to_dict(t) for t in tasks]


async def update_payment_status(
    db: AsyncSession,
    user: User,
    payment_id: str,
    new_status: str,
) -> dict:
    """Update a payment's status."""
    result = await db.execute(
        select(EmailPayment).where(
            EmailPayment.id == payment_id,
            EmailPayment.user_id == user.id,
        )
    )
    payment = result.scalar_one_or_none()
    if not payment:
        raise IntelligenceServiceError("Payment not found")

    try:
        payment.status = PaymentStatus(new_status)
    except ValueError:
        raise IntelligenceServiceError(f"Invalid status: {new_status}")

    payment.updated_at = datetime.now(timezone.utc)
    await db.commit()
    return _payment_to_dict(payment)


async def update_task_status(
    db: AsyncSession,
    user: User,
    task_id: str,
    new_status: str,
) -> dict:
    """Update a task's status."""
    result = await db.execute(
        select(EmailTask).where(
            EmailTask.id == task_id,
            EmailTask.user_id == user.id,
        )
    )
    task = result.scalar_one_or_none()
    if not task:
        raise IntelligenceServiceError("Task not found")

    try:
        task.status = TaskStatus(new_status)
    except ValueError:
        raise IntelligenceServiceError(f"Invalid status: {new_status}")

    task.updated_at = datetime.now(timezone.utc)
    await db.commit()
    return _task_to_dict(task)


async def get_upcoming_payment_dues(
    db: AsyncSession,
    user: User,
) -> list[dict]:
    """Get payments with future due dates for calendar display."""
    today = date.today()
    result = await db.execute(
        select(EmailPayment).where(
            EmailPayment.user_id == user.id,
            EmailPayment.due_date != None,  # noqa: E711
            EmailPayment.due_date >= today,
            EmailPayment.status != PaymentStatus.paid,
        ).order_by(EmailPayment.due_date.asc())
    )
    payments = result.scalars().all()

    # Return in calendar-event-like format
    return [
        {
            "id": f"payment-{p.id}",
            "type": "payment_due",
            "title": f"💰 Payment Due: {p.payment_to or p.description[:50]}",
            "description": p.description,
            "date": p.due_date.isoformat() if p.due_date else None,
            "start": f"{p.due_date.isoformat()}T09:00:00" if p.due_date else None,
            "end": f"{p.due_date.isoformat()}T09:30:00" if p.due_date else None,
            "amount": p.amount,
            "currency": p.currency,
            "payment_to": p.payment_to,
            "status": p.status.value,
            "is_all_day": True,
            "provider": "email_intelligence",
            "email_subject": p.email_subject,
            "email_from": p.email_from,
            "is_critical": p.is_critical_document,
        }
        for p in payments
    ]


async def get_intelligence_summary(
    db: AsyncSession,
    user: User,
) -> dict:
    """Get summary counts for the dashboard."""
    today = date.today()

    # Payment counts
    result = await db.execute(
        select(func.count(EmailPayment.id)).where(
            EmailPayment.user_id == user.id,
            EmailPayment.status == PaymentStatus.pending,
        )
    )
    pending_payments = result.scalar() or 0

    result = await db.execute(
        select(func.count(EmailPayment.id)).where(
            EmailPayment.user_id == user.id,
            EmailPayment.status == PaymentStatus.overdue,
        )
    )
    overdue_payments = result.scalar() or 0

    # Also mark payments as overdue if due_date has passed
    result = await db.execute(
        select(func.count(EmailPayment.id)).where(
            EmailPayment.user_id == user.id,
            EmailPayment.status == PaymentStatus.pending,
            EmailPayment.due_date != None,  # noqa: E711
            EmailPayment.due_date < today,
        )
    )
    newly_overdue = result.scalar() or 0
    overdue_payments += newly_overdue

    # Task counts
    result = await db.execute(
        select(func.count(EmailTask.id)).where(
            EmailTask.user_id == user.id,
            EmailTask.status == TaskStatus.pending,
        )
    )
    pending_tasks = result.scalar() or 0

    result = await db.execute(
        select(func.count(EmailTask.id)).where(
            EmailTask.user_id == user.id,
            EmailTask.status == TaskStatus.in_progress,
        )
    )
    in_progress_tasks = result.scalar() or 0

    result = await db.execute(
        select(func.count(EmailTask.id)).where(
            EmailTask.user_id == user.id,
            EmailTask.status == TaskStatus.completed,
        )
    )
    completed_tasks = result.scalar() or 0

    # Upcoming payment dues (next 7 days)
    from datetime import timedelta
    week_ahead = today + timedelta(days=7)
    result = await db.execute(
        select(func.count(EmailPayment.id)).where(
            EmailPayment.user_id == user.id,
            EmailPayment.due_date != None,  # noqa: E711
            EmailPayment.due_date >= today,
            EmailPayment.due_date <= week_ahead,
            EmailPayment.status != PaymentStatus.paid,
        )
    )
    upcoming_dues = result.scalar() or 0

    return {
        "pending_payments": pending_payments,
        "overdue_payments": overdue_payments,
        "pending_tasks": pending_tasks,
        "in_progress_tasks": in_progress_tasks,
        "completed_tasks": completed_tasks,
        "active_tasks": pending_tasks + in_progress_tasks,
        "upcoming_dues_this_week": upcoming_dues,
    }


def _parse_date(date_str: str | None) -> date | None:
    """Parse a date string in YYYY-MM-DD format."""
    if not date_str:
        return None
    try:
        return date.fromisoformat(date_str)
    except (ValueError, TypeError):
        return None


def _payment_to_dict(p: EmailPayment) -> dict:
    """Convert an EmailPayment to a dict."""
    return {
        "id": p.id,
        "email_id": p.email_id,
        "email_provider": p.email_provider,
        "email_subject": p.email_subject,
        "email_from": p.email_from,
        "amount": p.amount,
        "currency": p.currency,
        "due_date": p.due_date.isoformat() if p.due_date else None,
        "payment_to": p.payment_to,
        "description": p.description,
        "status": p.status.value,
        "is_critical_document": p.is_critical_document,
        "critical_document_details": p.critical_document_details,
        "created_at": p.created_at.isoformat() if p.created_at else None,
        "updated_at": p.updated_at.isoformat() if p.updated_at else None,
    }


def _task_to_dict(t: EmailTask) -> dict:
    """Convert an EmailTask to a dict."""
    return {
        "id": t.id,
        "email_id": t.email_id,
        "email_provider": t.email_provider,
        "email_subject": t.email_subject,
        "email_from": t.email_from,
        "title": t.title,
        "description": t.description,
        "due_date": t.due_date.isoformat() if t.due_date else None,
        "priority": t.priority.value,
        "status": t.status.value,
        "category": t.category,
        "created_at": t.created_at.isoformat() if t.created_at else None,
        "updated_at": t.updated_at.isoformat() if t.updated_at else None,
    }
