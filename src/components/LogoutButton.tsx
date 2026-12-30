"use client";

import { signOut } from "next-auth/react";

export default function LogoutButton() {
  return (
    <button
      onClick={() => signOut({ callbackUrl: "/woadmin/login" })}
      className="bg-teal-900 hover:bg-teal-950 rounded px-3 py-1"
    >
      יציאה
    </button>
  );
}
