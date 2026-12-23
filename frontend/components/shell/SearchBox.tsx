'use client';

import { useRouter } from 'next/navigation';
import { Search } from 'lucide-react';
import { useState } from 'react';

export function SearchBox() {
  const router = useRouter();
  const [q, setQ] = useState('');
  return (
    <form
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        router.push(`/search${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ''}`);
      }}
      className="flex h-10 w-full max-w-60 min-w-0 items-center gap-2 rounded-full bg-on-bar/15 px-3 focus-within:ring-2 focus-within:ring-info"
    >
      <Search size={18} aria-hidden className="shrink-0" />
      <input
        type="search"
        aria-label="Tìm trên UTT Connect"
        placeholder="Tìm trên UTT Connect"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        className="min-w-0 flex-1 bg-transparent text-on-bar placeholder:text-on-bar/70 focus:outline-none"
      />
    </form>
  );
}
