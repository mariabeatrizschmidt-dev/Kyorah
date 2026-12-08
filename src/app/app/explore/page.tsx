import Link from "next/link";
import { ArrowUpRight, BookOpen, Code2, Compass, Lightbulb, Search, Sparkles } from "lucide-react";
import { AppPageHeader } from "@/components/app-page-header";

const pathways = [
  { title: "Escrita", description: "Estruture ideias, revise textos e desenvolva rascunhos com o modelo selecionado.", icon: BookOpen, prompt: "Ajude-me a desenvolver esta ideia em um texto claro e bem estruturado: " },
  { title: "Programação", description: "Explore soluções, compreenda código e planeje implementações técnicas.", icon: Code2, prompt: "Ajude-me a analisar ou implementar esta tarefa de programação: " },
  { title: "Estudos", description: "Organize um plano de estudo e aprofunde um tema no ritmo que preferir.", icon: Lightbulb, prompt: "Explique este tema passo a passo e sugira uma forma de estudá-lo: " },
  { title: "Pesquisa", description: "Investigue perguntas e, quando necessário, use a pesquisa web disponível no workspace.", icon: Search, prompt: "Ajude-me a pesquisar e analisar este assunto: " },
  { title: "Criatividade", description: "Desenvolva conceitos, alternativas e perspectivas para novos projetos.", icon: Sparkles, prompt: "Vamos explorar ideias criativas para este projeto: " },
  { title: "Produtividade", description: "Transforme objetivos em prioridades, próximos passos e planos de execução.", icon: Compass, prompt: "Ajude-me a transformar este objetivo em um plano de ação: " },
];

export default function ExplorePage() {
  return (
    <section className="ke-page">
      <AppPageHeader
        eyebrow="Explorar Kyorah"
        title="Por onde começar?"
        description="Escolha um caminho para abrir uma conversa real no workspace. As respostas dependem do modelo selecionado e dos serviços configurados."
      />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {pathways.map(({ title, description, icon: Icon, prompt }) => (
          <Link
            key={title}
            href={{ pathname: "/app", query: { new: "1", prompt } }}
            className="group rounded-2xl border border-white/[0.08] bg-white/[0.025] p-5 transition hover:-translate-y-0.5 hover:border-white/[0.16] hover:bg-white/[0.04]"
          >
            <div className="flex items-center justify-between">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-violet-300/15 bg-violet-300/[0.06] text-violet-200">
                <Icon className="h-4 w-4" />
              </span>
              <ArrowUpRight className="h-4 w-4 text-zinc-700 transition group-hover:text-zinc-300" />
            </div>
            <h2 className="mt-5 text-sm font-medium text-zinc-200">{title}</h2>
            <p className="mt-2 text-xs leading-5 text-zinc-500">{description}</p>
          </Link>
        ))}
      </div>
      <p className="mt-8 text-center text-[10px] tracking-wide text-zinc-600">
        OMNIA | APEIRONlabs — Powered by EVORIAN
      </p>
    </section>
  );
}
