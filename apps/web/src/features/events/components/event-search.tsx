"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowUpRight, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { routes } from "@/constants/routes";
export function EventSearch() {
  const [search, setSearch] = useState("");
  const router = useRouter();
  return (
    <form
      className="hero-search"
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        router.push(`${routes.events}?search=${encodeURIComponent(search)}`);
      }}
    >
      <Search size={22} />
      <label htmlFor="home-search" className="sr-only">
        Search events
      </label>
      <Input
        id="home-search"
        placeholder="An artist, a game, a good night out…"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      <Button type="submit">
        Find your next
        <ArrowUpRight size={20} />
      </Button>
    </form>
  );
}
