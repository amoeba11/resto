import { inngest } from "@resto/agents";
import { serve } from "inngest/next";
import { orderingFunctions } from "@/server/agent";

/** Inngest calls this endpoint to run the Ordering agent's workflows. */
export const { GET, POST, PUT } = serve({ client: inngest, functions: orderingFunctions });
