import { useState } from "react";
import { reverseGeocode } from "../api";

/**
 * "Use my current location": asks the browser for the position and turns it
 * into a place name through the API's reverse geocoder.
 */
export function useCurrentPlace(
  onPlace: (label: string) => void,
  onError: (message: string) => void,
) {
  const [locating, setLocating] = useState(false);

  const locate = () => {
    if (!("geolocation" in navigator)) {
      onError("Location is not available in this browser.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const place = await reverseGeocode(pos.coords.latitude, pos.coords.longitude);
          onPlace(place.label);
        } catch {
          onError("Could not resolve your location. Type the origin instead.");
        } finally {
          setLocating(false);
        }
      },
      () => {
        setLocating(false);
        onError("Location permission was denied. Type the origin instead.");
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 300_000 },
    );
  };

  return { locating, locate };
}
