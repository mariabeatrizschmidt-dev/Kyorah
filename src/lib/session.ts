import { cache } from "react";
import { auth } from "@/auth";

// Deduplicate Auth.js session decoding across the protected layout and server pages
// rendered for the same request. API routes keep their own authentication checks.
export const getSession = cache(async () => auth());
