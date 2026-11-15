import type { Category, EventFilters } from "@/types/domain";

export const categories: Category[] = [
  "Music",
  "Sports",
  "Theatre",
  "Comedy",
  "Arts",
];
export const defaultEventFilters: EventFilters = {
  search: "",
  category: "All",
  location: "",
  from: "",
  to: "",
  sort: "date",
  page: 1,
  pageSize: 6,
};
