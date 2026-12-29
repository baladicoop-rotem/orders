"use client";

import { signOut } from "next-auth/react";

export default function LogoutButton() {
  return (
    <button
      onClick={() => signOut({ callbackUrl: "/woadmin/login" })}
      className="bg-green-900 hover:bg-green-950 rounded px-3 py-1"
    >
      יציאה
    </button>
  );
}
