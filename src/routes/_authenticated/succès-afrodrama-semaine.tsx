import { createFileRoute } from "@tanstack/react-router";
import { PlanSuccess } from "@/components/PlanSuccess";

// Secret post-payment landing: never linked from the public app.
export const Route = createFileRoute("/_authenticated/succès-afrodrama-semaine")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Paiement Afro Drama hebdomadaire — Vérification — Afro Drama Hub" },
      { name: "robots", content: "noindex, nofollow" },
      { name: "description", content: "Vérification du paiement pour votre accès VIP Afro Drama hebdomadaire." },
      { property: "og:title", content: "Paiement Afro Drama hebdomadaire — Vérification — Afro Drama Hub" },
      { property: "og:description", content: "Vérification du paiement pour votre accès VIP Afro Drama hebdomadaire." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => <PlanSuccess planId="afrodrama-semaine" label="Plan Afro Drama — Semaine" />,
});
