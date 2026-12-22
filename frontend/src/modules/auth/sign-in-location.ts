/** What the sign-in request tells the server about this device’s location. */
export interface SignInLocation {
  status: 'granted' | 'denied' | 'unavailable'
  lat?: number
  lng?: number
  accuracy?: number
}

function readPosition(highAccuracy: boolean, timeout: number): Promise<SignInLocation> {
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (position) =>
        resolve({
          status: 'granted',
          lat: Number(position.coords.latitude.toFixed(6)),
          lng: Number(position.coords.longitude.toFixed(6)),
          accuracy: Number.isFinite(position.coords.accuracy) ? Math.max(0, Math.round(position.coords.accuracy)) : undefined,
        }),
      (error) => resolve({ status: error.code === error.PERMISSION_DENIED ? 'denied' : 'unavailable' }),
      { enableHighAccuracy: highAccuracy, timeout, maximumAge: 0 },
    )
  })
}

/**
 * Asks the browser where this device is, for the session record. Sign-in continues when the person declines or the
 * reading fails: the session then keeps the network location only.
 */
export async function captureSignInLocation(): Promise<SignInLocation> {
  if (typeof navigator === 'undefined' || !navigator.geolocation) return { status: 'unavailable' }
  const precise = await readPosition(true, 8000)
  if (precise.status !== 'unavailable') return precise
  return readPosition(false, 4000)
}
