import base64
import json
import logging
from fastapi import APIRouter, Depends, Request, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from app.core.database import get_db
from app.core.websockets import manager
from app.models.user import User
from app.models.oauth_token import OAuthToken

router = APIRouter(prefix="/api/webhooks", tags=["webhooks"])
logger = logging.getLogger(__name__)


@router.get("/test")
async def test_webhook():
    return {"status": "ok", "message": "Webhook system is reachable"}


@router.post("/google/pubsub")
async def google_pubsub_webhook(request: Request, db: AsyncSession = Depends(get_db)):
    """
    Handle Google Pub/Sub push notifications from Gmail Watch API.
    """
    try:
        body = await request.json()
        if not body or "message" not in body:
            return {"status": "ignored"}

        # Pub/Sub sends data in base64
        data_b64 = body["message"].get("data")
        if not data_b64:
            return {"status": "ignored"}

        data_str = base64.b64decode(data_b64).decode("utf-8")
        data = json.loads(data_str)

        email_address = data.get("emailAddress")
        history_id = data.get("historyId")

        if email_address:
            # Find user with an OAuth token that matches this provider email
            result = await db.execute(
                select(User)
                .join(OAuthToken, User.id == OAuthToken.user_id)
                .where(
                    OAuthToken.provider == "google",
                    OAuthToken.provider_email == email_address
                )
            )
            user = result.scalar_one_or_none()
            
            if user:
                # Notify the user's frontend via WebSocket
                await manager.send_personal_message(
                    {
                        "type": "gmail_update",
                        "email": email_address,
                        "history_id": history_id,
                        "message": "New email activity detected."
                    },
                    str(user.id)
                )
                logger.info(f"Notified user {user.id} of Gmail update")
            else:
                logger.warning(f"Received Gmail update for unknown user: {email_address}")

        return {"status": "success"}
    except Exception as e:
        logger.error(f"Error processing Google Pub/Sub webhook: {e}")
        # Pub/Sub will retry on non-200 responses
        return {"status": "error", "message": str(e)}
