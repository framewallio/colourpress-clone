"use client";

import { usePathname } from "next/navigation";

export default function StorefrontOnly({ children, hidden = false }) {
  const pathname = usePathname();
  if (hidden || pathname === "/admin" || pathname.startsWith("/admin/") || pathname === "/maintenance") return null;
  return <div className="cp-storefront-only" style={{ display: "contents" }}>{children}</div>;
}
