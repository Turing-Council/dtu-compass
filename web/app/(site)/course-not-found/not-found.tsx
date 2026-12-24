// This page is served with status 404 (proxy.ts), and then Next takes the title from here and not from page.tsx.
export { default, generateMetadata } from "./page";
