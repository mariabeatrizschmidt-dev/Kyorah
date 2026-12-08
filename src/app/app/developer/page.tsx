import { AppPageHeader } from "@/components/app-page-header";
import { getModelAvailability, getPublicModels, MODELS } from "@/lib/models";

function getStatusLabel(availability: string, published: boolean) {
  if (!published) return "Não publicado";
  if (availability === "available") return "Disponível";
  if (availability === "invalid") return "Configuração inválida";
  return "Configuração pendente";
}

export default function DeveloperPage() {
  const publishedModels = new Set(getPublicModels());

  return (
    <section className="ke-page">
      <AppPageHeader
        eyebrow="OMNIA Intelligence"
        title="Integrações"
        description="Estado de publicação e configuração dos modelos. Credenciais e endpoints são gerenciados exclusivamente no servidor."
      />
      <div className="grid gap-3 md:grid-cols-2">
        {MODELS.map((model) => {
          const published = publishedModels.has(model.id);
          const availability = getModelAvailability(model.id);
          const status = getStatusLabel(availability, published);
          return (
            <article key={model.id} className="ke-integration-card">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <h2>{model.name} {model.version}</h2>
                  <p>{model.edition}</p>
                </div>
                <span data-state={availability} data-published={published}>{status}</span>
              </div>
              <p className="ke-integration-description">{model.description}</p>
              <p className="ke-integration-id">{model.id}</p>
            </article>
          );
        })}
      </div>
      <p className="mt-6 text-xs leading-5 text-zinc-500">
        Um modelo só aparece para uso quando estiver publicado, autorizado pelo plano da conta e corretamente configurado no servidor.
      </p>
    </section>
  );
}
