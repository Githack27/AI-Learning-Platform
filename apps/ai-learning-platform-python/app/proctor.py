"""Local, stateless exam camera check. Frames never leave the Python worker."""

import asyncio
import hmac
import io
import os
from functools import lru_cache
from pathlib import Path

import cv2
import numpy as np
from fastapi import APIRouter, HTTPException, Request
from PIL import Image, UnidentifiedImageError

router = APIRouter()
slot = asyncio.Semaphore(1)
MODEL_DIR = Path(os.getenv("EXAM_MODEL_DIR", "/opt/exam-models"))
MAX_BYTES = 96 * 1024


@lru_cache(maxsize=1)
def detectors():
    cv2.setNumThreads(1)
    face = cv2.FaceDetectorYN.create(str(MODEL_DIR / "face.onnx"), "", (320, 240), 0.82)
    objects = cv2.dnn.readNetFromONNX(str(MODEL_DIR / "objects.onnx"))
    return face, objects


def inspect_frame(payload: bytes) -> str:
    try:
        with Image.open(io.BytesIO(payload), formats=["JPEG"]) as image:
            width, height = image.size
            if not (160 <= width <= 640 and 120 <= height <= 640):
                raise ValueError("Unsupported frame dimensions")
            rgb = np.asarray(image.convert("RGB"))
    except (
        ValueError,
        OSError,
        UnidentifiedImageError,
        Image.DecompressionBombError,
    ) as error:
        raise ValueError("Invalid camera frame") from error

    face, objects = detectors()
    # Letterbox to preserve the aspect ratio used by the COCO object detector.
    scale = 416 / max(width, height)
    resized = cv2.resize(rgb, (round(width * scale), round(height * scale)))
    square = np.zeros((416, 416, 3), dtype=np.float32)
    h, w = resized.shape[:2]
    top, left = (416 - h) // 2, (416 - w) // 2
    square[top : top + h, left : left + w] = resized
    square -= (103.53, 116.28, 123.675)
    square /= (57.375, 57.12, 58.395)
    objects.setInput(cv2.dnn.blobFromImage(square))
    outputs = objects.forward(objects.getUnconnectedOutLayersNames())
    # Only presence matters. NanoDet exposes one 80-class score vector per anchor.
    for scores in outputs:
        if scores.shape[-1] == 80 and np.max(scores[..., [62, 63, 67, 73]]) >= 0.55:
            return "restricted_object"  # TV/monitor, laptop, cell phone, book
    face.setInputSize((width, height))
    _, faces = face.detect(cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR))
    if faces is None:
        return "face_missing"
    if len(faces) > 1:
        return "multiple_faces"
    x1, y1, x2, y2, nose_x, nose_y = faces[0, 4:10]
    eye_span = max(1, abs(x2 - x1))
    if (
        abs(nose_x - (x1 + x2) / 2) / eye_span > 0.42
        or (nose_y - (y1 + y2) / 2) / eye_span > 1.05
    ):
        return "turned_away"
    return "clear"


@router.post("/internal/exams/frame")
async def camera_frame(request: Request):
    secret = os.environ.get("KNOWLEDGE_INTERNAL_TOKEN", "")
    if not secret or not hmac.compare_digest(
        request.headers.get("authorization", ""), f"Bearer {secret}"
    ):
        raise HTTPException(401, "Authorization required")
    if request.headers.get("content-type") != "image/jpeg":
        raise HTTPException(415, "JPEG required")
    body = bytearray()
    async with asyncio.timeout(5):
        async for chunk in request.stream():
            if len(body) + len(chunk) > MAX_BYTES:
                raise HTTPException(413, "Camera frame too large")
            body.extend(chunk)
    try:
        await asyncio.wait_for(slot.acquire(), timeout=1.5)
    except TimeoutError:
        raise HTTPException(503, "Camera processor is busy") from None
    # Hold the slot until inference really finishes, including after a disconnected request.
    work = asyncio.create_task(asyncio.to_thread(inspect_frame, bytes(body)))
    work.add_done_callback(lambda _: slot.release())
    try:
        return {"signal": await asyncio.shield(work)}
    except ValueError:
        raise HTTPException(422, "Invalid camera frame") from None
