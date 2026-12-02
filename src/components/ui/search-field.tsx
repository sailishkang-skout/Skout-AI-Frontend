"use client";

import { useEffect, useRef, useState } from "react";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";

/** Search box that reports its trimmed value once typing pauses. */
export function SearchField({
  onSearch,
  placeholder,
  delayMs = 300,
}: {
  onSearch: (value: string) => void;
  placeholder: string;
  delayMs?: number;
}) {
  const [value, setValue] = useState("");
  // Only changes are reported: re-announcing the same search would send the list back to page one.
  const reported = useRef("");
  useEffect(() => {
    if (value.trim() === reported.current) return;
    const id = setTimeout(() => {
      reported.current = value.trim();
      onSearch(reported.current);
    }, delayMs);
    return () => clearTimeout(id);
  }, [value, delayMs, onSearch]);
  return (
    <div className="relative w-full sm:w-72">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
      <Input type="search" value={value} onChange={(e) => setValue(e.target.value)} placeholder={placeholder} aria-label={placeholder} className="pl-9" maxLength={200} />
    </div>
  );
}
