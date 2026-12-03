export async function POST() {
  return Response.json({ ok: false, reason: "not_configured" }, { status: 410 });
}
