export function POST() {
  return Response.json({ success: false, error: "google_required" }, { status: 410 });
}
