import { BadgeCheck } from "lucide-react";
import { isOfficialAccount } from "@/lib/official-account";

export function OfficialBadge({ email }: { email?: string | null }) {
  return isOfficialAccount(email) ? (
    <BadgeCheck role="img" aria-label="Verified Loveline owner" className="ml-1 inline-block size-4 align-middle fill-blue-600 stroke-white" />
  ) : null;
}
