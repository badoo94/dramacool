import { createFileRoute } from "@tanstack/react-router";
import { PlanSuccess } from "@/components/PlanSuccess";

// Secret post-payment landing: never linked from the public app.
export const Route = createFileRoute("/_authenticated/succès-general-mois")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Paiement Général mensuel — Vérification — Afro Drama Hub" },
      { name: "robots", content: "noindex, nofollow" },
      { name: "description", content: "Vérification du paiement pour votre accès VIP Général mensuel." },
      { property: "og:title", content: "Paiement Général mensuel — Vérification — Afro Drama Hub" },
      { property: "og:description", content: "Vérification du paiement pour votre accès VIP Général mensuel." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => <PlanSuccess planId="general-mois" label="Plan Général — Mois" />,
});
