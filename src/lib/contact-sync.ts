export type ContactDetails = { email?: string[]; tel?: string[] };

export function normalizeContactDetails(contacts: ContactDetails[]) {
  const emails = new Set<string>();
  const phones = new Set<string>();
  for (const contact of contacts) {
    for (const address of contact.email ?? []) {
      const email = address.trim().toLowerCase();
      if (email.length <= 254 && /^[^\s@]+@[^\s@]+$/.test(email)) emails.add(email);
    }
    for (const number of contact.tel ?? []) {
      const phone = number.trim().replace(/^tel:/i, "").replace(/[().\s-]/g, "").replace(/^00/, "+");
      if (/^\+[1-9][0-9]{7,14}$/.test(phone)) phones.add(phone);
    }
  }
  return { emails: [...emails], phones: [...phones] };
}

export function readVCard(text: string): ContactDetails {
  const email: string[] = [];
  const tel: string[] = [];
  const unfolded = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").replace(/\n[ \t]/g, "");
  if (!/^BEGIN:VCARD\s*$/im.test(unfolded)) throw new Error("Choose a vCard contacts export (.vcf).");
  for (const line of unfolded.split(/\r?\n/)) {
    const colon = line.match(/^(?:[^":]|"[^"]*")*:/)?.[0].length;
    if (colon === undefined) continue;
    const key = line.slice(0, colon - 1).split(";")[0]?.split(".").pop()?.toUpperCase();
    const value = line.slice(colon);
    if (key === "EMAIL") email.push(value.replace(/^mailto:/i, ""));
    if (key === "TEL") tel.push(value);
  }
  return { email, tel };
}
