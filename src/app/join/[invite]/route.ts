import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { PARTNER_INVITE_COOKIE } from "@/lib/partner-invite";

export async function GET(request: NextRequest, { params }: { params: Promise<{ invite: string }> }) {
  const { invite } = await params;
  if (!z.uuid().safeParse(invite).success) return new Response("Invalid invitation link", { status: 404 });
  const response = new NextResponse(null, { status: 307, headers: { Location: "/join/accept" } });
  response.cookies.set(PARTNER_INVITE_COOKIE, invite, {
    httpOnly: true, sameSite: "lax", secure: request.nextUrl.protocol === "https:",
    path: "/", maxAge: 60 * 60 * 24 * 7,
  });
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
