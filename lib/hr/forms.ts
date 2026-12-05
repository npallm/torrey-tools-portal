import { redirect } from "next/navigation";

export function field(formData: FormData, name: string) {
  return String(formData.get(name) ?? "");
}

/** Runs a mutation and sends validation failures back to the page as ?error=. */
export async function runOrRedirect(path: string, work: () => Promise<unknown>) {
  try {
    await work();
  } catch (error) {
    if (error instanceof Error && !("digest" in error)) {
      redirect(`${path}${path.includes("?") ? "&" : "?"}error=${encodeURIComponent(error.message)}`);
    }
    throw error;
  }
}
