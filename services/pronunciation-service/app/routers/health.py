import torch
from fastapi import APIRouter
from app.config import MODEL_ID, DEVICE

router = APIRouter(tags=["Health"])


@router.get("/health")
async def health_check():
    cuda_available = torch.cuda.is_available()
    device_name = torch.cuda.get_device_name(0) if cuda_available else "CPU"
    
    return {
        "status": "ok",
        "service": "helix-pronunciation-service",
        "version": "1.0.0",
        "model_id": MODEL_ID,
        "device": DEVICE or ("cuda" if cuda_available else "cpu"),
        "hardware": device_name,
        "cuda_available": cuda_available
    }
