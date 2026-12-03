export const cameraMessage = {
  clear: 'One face in frame. Your camera is ready.',
  face_missing: 'Center your face and check the lighting.',
  multiple_faces:
    'More than one face is visible. Find a space where you can sit alone.',
  turned_away: 'Face the screen so both eyes are visible.',
  restricted_object:
    'A book, phone or additional screen may be visible. Clear your desk and background.',
  frozen: 'The camera image is unchanged. Check that live video is flowing.',
}

export function stopCamera(camera) {
  camera?.stream.getTracks().forEach((track) => track.stop())
  if (camera) camera.video.srcObject = null
}

export async function openCamera() {
  if (!navigator.mediaDevices?.getUserMedia)
    throw Error(
      'Camera access requires HTTPS or localhost and a browser with camera support.',
    )
  let stream
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: 'user',
        width: { ideal: 640 },
        height: { ideal: 480 },
        frameRate: { ideal: 8, max: 15 },
      },
    })
    const video = document.createElement('video')
    video.muted = true
    video.playsInline = true
    video.srcObject = stream
    await video.play()
    return { video, stream, canvas: document.createElement('canvas') }
  } catch (error) {
    stream?.getTracks().forEach((track) => track.stop())
    const reasons = {
      NotAllowedError:
        'Allow camera access in your browser and operating system, then try again.',
      NotFoundError: 'Connect a webcam, then check it again.',
      NotReadableError: 'Close other apps using your camera and try again.',
    }
    throw Error(
      reasons[error.name] ||
        'The camera could not start. Check its connection and try again.',
    )
  }
}
export function frameFrom(camera) {
  const track = camera?.stream.getVideoTracks()[0]
  if (
    !track ||
    track.readyState !== 'live' ||
    track.muted ||
    camera.video.readyState < 2
  )
    throw Error(
      'Live camera video is unavailable. Check the camera connection.',
    )
  const { video, canvas } = camera
  const scale = Math.min(1, 480 / Math.max(video.videoWidth, video.videoHeight))
  canvas.width = Math.round(video.videoWidth * scale)
  canvas.height = Math.round(video.videoHeight * scale)
  canvas
    .getContext('2d', { alpha: false })
    .drawImage(video, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/jpeg', 0.68).split(',')[1]
}
