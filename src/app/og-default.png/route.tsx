import { ImageResponse } from "next/og";

// Default Open Graph image (1200x630): wordmark on the brand green. Static: rendered once and cached.
export const dynamic = "force-static";

export function GET() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          background: "#0b6e4f",
          color: "#ffffff",
        }}
      >
        <div style={{ fontSize: 168, fontWeight: 700, letterSpacing: -4 }}>Pretzuri</div>
        <div style={{ fontSize: 40, opacity: 0.9, marginTop: 8 }}>Compară prețuri · Compare prices</div>
      </div>
    ),
    { width: 1200, height: 630 },
  );
}
