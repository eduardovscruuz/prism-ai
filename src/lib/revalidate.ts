import { mutate } from "swr";

/** Revalida todos os dados da API em cache (após qualquer alteração: renomear, apagar, ajustar…). */
export function revalidateApi() {
  return mutate((key) => typeof key === "string" && key.startsWith("/api/"), undefined, { revalidate: true });
}
