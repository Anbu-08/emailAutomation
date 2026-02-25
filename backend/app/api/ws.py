from fastapi import APIRouter, WebSocket, WebSocketDisconnect, Depends
from app.core.security import decode_token
from app.core.websockets import manager

router = APIRouter(prefix="/ws", tags=["websocket"])


@router.websocket("/{token}")
async def websocket_endpoint(websocket: WebSocket, token: str):
    """
    WebSocket endpoint for real-time updates.
    The token is used to authenticate the user.
    """
    try:
        # Decode token to get user ID
        payload = decode_token(token)
        user_id = payload.get("sub")
        
        if not user_id:
            await websocket.close(code=1008) # Policy Violation
            return

        await manager.connect(str(user_id), websocket)
        
        try:
            while True:
                # Keep connection alive and listen for any client messages
                data = await websocket.receive_text()
                # We don't really expect messages from client for now
                # but we can handle ping/pong if needed
        except WebSocketDisconnect:
            manager.disconnect(str(user_id), websocket)
            
    except Exception:
        await websocket.close(code=1006) # Abnormal Closure
