"""Email Intelligence API — scan emails, manage payments and tasks."""

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.security import get_current_user
from app.models.user import User
from app.services.email_intelligence_service import (
    scan_emails_for_intelligence,
    get_payments,
    get_tasks,
    update_payment_status,
    update_task_status,
    get_upcoming_payment_dues,
    get_intelligence_summary,
    IntelligenceServiceError,
)

router = APIRouter(prefix="/api/intelligence", tags=["intelligence"])


# --- Schemas ---

class StatusUpdateRequest(BaseModel):
    status: str


# --- Routes ---

@router.post("/scan")
async def api_scan_emails(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Scan recent emails for payments, tasks, and critical documents using AI."""
    try:
        result = await scan_emails_for_intelligence(db, user)
        return result
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Scan failed: {str(e)}")


@router.get("/payments")
async def api_get_payments(
    status: str | None = Query(None, description="Filter by status: pending, paid, overdue"),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """List payments extracted from emails."""
    payments = await get_payments(db, user, status=status)
    return {"payments": payments, "total": len(payments)}


@router.get("/tasks")
async def api_get_tasks(
    status: str | None = Query(None, description="Filter by status: pending, in_progress, completed"),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """List tasks extracted from emails, sorted by due date ascending."""
    tasks = await get_tasks(db, user, status=status)
    return {"tasks": tasks, "total": len(tasks)}


@router.patch("/payments/{payment_id}")
async def api_update_payment(
    payment_id: str,
    body: StatusUpdateRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Update a payment's status (pending, paid, overdue)."""
    try:
        payment = await update_payment_status(db, user, payment_id, body.status)
        return payment
    except IntelligenceServiceError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.patch("/tasks/{task_id}")
async def api_update_task(
    task_id: str,
    body: StatusUpdateRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Update a task's status (pending, in_progress, completed)."""
    try:
        task = await update_task_status(db, user, task_id, body.status)
        return task
    except IntelligenceServiceError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.get("/calendar-items")
async def api_get_calendar_items(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Get payment dues as calendar-compatible items."""
    items = await get_upcoming_payment_dues(db, user)
    return {"items": items, "total": len(items)}


@router.get("/summary")
async def api_get_summary(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Get intelligence summary counts for dashboard widgets."""
    return await get_intelligence_summary(db, user)
