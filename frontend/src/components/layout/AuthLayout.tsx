import { motion } from "framer-motion";
import { Check } from "lucide-react";
import { CoinMark, CoinRing } from "@/components/ui/coin-ring";

interface AuthLayoutProps {
  children: React.ReactNode;
  title: string;
  subtitle: string;
  icon: React.ReactNode;
}

const FEATURES = [
  { label: "Suivi des dépenses au quotidien", desc: "Chaque opération classée par catégorie" },
  { label: "Budgets et objectifs d'épargne", desc: "Une pièce qui se remplit, un seuil qui prévient" },
  { label: "Plusieurs comptes et devises", desc: "Totaux convertis dans votre devise" },
];

/**
 * Écrans d'authentification « Sauge & Or » (docs/DESIGN.md § 7) : panneau de
 * marque sable à gauche (bureau), carte de formulaire à droite.
 */
export function AuthLayout({ children, title, subtitle, icon }: AuthLayoutProps) {
  return (
    <div className="min-h-screen flex bg-background">
      {/* Panneau de marque (bureau) */}
      <div className="hidden lg:flex w-1/2 min-h-screen items-center justify-center bg-surface-subtle border-r border-border">
        <motion.div
          initial={{ opacity: 0, x: -24 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.5, ease: "easeOut" }}
          className="max-w-md px-12"
        >
          <div className="flex items-center gap-3 mb-10">
            <CoinMark size={44} />
            <span className="text-2xl font-extrabold tracking-tight text-foreground">Fin-Track</span>
          </div>

          <h2 className="text-[34px] font-extrabold leading-tight tracking-tight text-foreground mb-4">
            Gérez vos finances, <span className="text-primary">sereinement</span>.
          </h2>
          <p className="text-base leading-relaxed text-muted-foreground mb-10">
            Dépenses, budgets, épargne et comptes réunis au même endroit, avec un
            seul repère : ce qu'il vous reste pour vivre ce mois-ci.
          </p>

          <ul className="space-y-4">
            {FEATURES.map((f) => (
              <li key={f.label} className="flex items-start gap-3">
                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary-hover">
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
                <span>
                  <span className="block text-[15px] font-bold text-foreground">{f.label}</span>
                  <span className="block text-sm text-muted-foreground">{f.desc}</span>
                </span>
              </li>
            ))}
          </ul>

          {/* Illustration de la pièce, présentée comme un exemple */}
          <figure className="mt-12 flex items-center gap-5 rounded-[var(--radius-2xl)] bg-card p-5">
            <CoinRing value={62} size={96} showValue inverted label="Exemple : reste à vivre de 62 %" />
            <figcaption className="text-sm text-muted-foreground">
              <span className="block font-bold text-foreground">Exemple de reste à vivre</span>
              La pièce reste sauge tant que tout va bien, passe au doré sous 30 %
              et à la terre cuite sous 10 %.
            </figcaption>
          </figure>
        </motion.div>
      </div>

      {/* Formulaire */}
      <main className="flex-1 flex items-center justify-center px-4 py-10 sm:p-6">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.05 }}
          className="w-full max-w-md"
        >
          <div className="lg:hidden flex items-center justify-center gap-2 mb-8">
            <CoinMark size={36} />
            <span className="text-xl font-extrabold tracking-tight text-foreground">Fin-Track</span>
          </div>

          <div className="rounded-[28px] bg-card p-6 sm:p-8 shadow-[var(--shadow-soft)]">
            <div className="text-center mb-6">
              <div className="w-12 h-12 rounded-full bg-primary-soft text-primary-hover flex items-center justify-center mx-auto mb-3">
                {icon}
              </div>
              <h1 className="text-[22px] font-extrabold text-foreground">{title}</h1>
              <p className="text-sm text-muted-foreground mt-1">{subtitle}</p>
            </div>

            {children}
          </div>
        </motion.div>
      </main>
    </div>
  );
}
