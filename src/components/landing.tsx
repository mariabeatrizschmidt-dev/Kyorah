
"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowDown,
  ArrowUpRight,
  Atom,
  Code2,
  Layers3,
  Sparkles,
  Zap,
  Languages,
  ChevronDown,
  Menu,
  X,
} from "lucide-react";

import { Brand, KyorahWordmark } from "@/components/brand";

import "./landing.css";

import GradientASCII from "./react-bits/GradientASCII/GradientASCII";

type Language = "pt-BR" | "en-US";

const SECTION_IDS = ["manifesto", "models", "ecosystem", "evorian"];

const translations = {
  "pt-BR": {
    nav: ["Manifesto", "Modelos", "Ecossistema", "EVORIAN"],
    login: "Login",
    signup: "Criar conta",
    heroEyebrow: "AI WORKSPACE & DEVELOPER PLATFORM",
    heroKicker: "OMNIA APRESENTA",
    heroTitle: <>Intelligence,<br /><span>without boundaries.</span></>,
    heroCopy:
      "Um espaço unificado para pensar, criar e desenvolver com inteligência artificial.",
    explore: "Explorar a Kyorah",
    manifestoLabel: "02 — MANIFESTO",
    manifestoTitle: <>Inteligência é<br /><em>possibilidade.</em></>,
    manifestoCopy:
      "A Kyorah nasce para aproximar pessoas, ideias e tecnologia. Um ambiente onde a inteligência artificial deixa de ser uma ferramenta isolada e passa a fazer parte de um processo contínuo de criação.",
    fusionLabel: "A BASE DA EXPERIÊNCIA",
    fusionTitle: "O que é a Kyorah Fusion Core?",
    fusionCopy:
      "A Fusion Core é o núcleo que conecta a experiência Kyorah: modelos, ferramentas e fluxos de trabalho reunidos em uma arquitetura integrada.",
    modelsLabel: "03 — FAMÍLIA DE INTELIGÊNCIA",
    modelsTitle: <>Uma família.<br /><em>Múltiplas perspectivas.</em></>,
    modelsCopy:
      "Modelos especializados, reunidos em uma única experiência.",
    models: [
      ["01", "Jykre 1.4", "Insight", "Análise e compreensão"],
      ["02", "Ijehegui 1.6", "Horyzon", "Exploração e perspectiva"],
      ["03", "HáKar 2.0", "Exodum", "Inteligência de nova geração"],
      ["04", "Maena Coder 2.0", "Syntax", "Código e desenvolvimento"],
    ],
    ecosystemLabel: "04 — ECOSSISTEMA",
    ecosystemTitle: <>Mais do que modelos.<br /><em>Um ecossistema.</em></>,
    ecosystemCopy:
      "Uma base integrada para transformar ideias em trabalho, conhecimento e criação.",
    ecosystemItems: [
      ["Workspace", "Um espaço para pensar e criar."],
      ["Developer Platform", "Ferramentas para construir."],
      ["Fusion Core", "Conexão entre modelos e experiências."],
    ],
    evorianLabel: "05 — A FUNDAÇÃO",
    evorianTitle: <>Quem é a<br /><em>EVORIAN?</em></>,
    evorianCopy:
      "A EVORIAN é o ecossistema de inovação que reúne iniciativas, tecnologia e criatividade para construir experiências com propósito e visão de futuro.",
    finalLabel: "06 — SEU PRÓXIMO PASSO",
    finalTitle: <>O próximo passo<br /><em>começa aqui.</em></>,
    finalCopy: "Entre na Kyorah e descubra um novo espaço para criar.",
  },
  "en-US": {
    nav: ["Manifesto", "Models", "Ecosystem", "EVORIAN"],
    login: "Log in",
    signup: "Create account",
    heroEyebrow: "AI WORKSPACE & DEVELOPER PLATFORM",
    heroKicker: "OMNIA PRESENTS",
    heroTitle: <>Intelligence,<br /><span>without boundaries.</span></>,
    heroCopy:
      "A unified space to think, create, and develop with artificial intelligence.",
    explore: "Explore Kyorah",
    manifestoLabel: "02 — MANIFESTO",
    manifestoTitle: <>Intelligence is<br /><em>possibility.</em></>,
    manifestoCopy:
      "Kyorah was created to bring people, ideas, and technology closer together. An environment where artificial intelligence goes beyond being an isolated tool and becomes part of a continuous creative process.",
    fusionLabel: "THE FOUNDATION OF THE EXPERIENCE",
    fusionTitle: "What is Kyorah Fusion Core?",
    fusionCopy:
      "Fusion Core is the central foundation connecting the Kyorah experience: models, tools, and workflows brought together in an integrated architecture.",
    modelsLabel: "03 — INTELLIGENCE FAMILY",
    modelsTitle: <>One family.<br /><em>Multiple perspectives.</em></>,
    modelsCopy:
      "Specialized models, brought together in one experience.",
    models: [
      ["01", "Jykre 1.4", "Insight", "Analysis and understanding"],
      ["02", "Ijehegui 1.6", "Horyzon", "Exploration and perspective"],
      ["03", "HáKar 2.0", "Exodum", "Next-generation intelligence"],
      ["04", "Maena Coder 2.0", "Syntax", "Code and development"],
    ],
    ecosystemLabel: "04 — ECOSYSTEM",
    ecosystemTitle: <>More than models.<br /><em>An ecosystem.</em></>,
    ecosystemCopy:
      "An integrated foundation for turning ideas into work, knowledge, and creation.",
    ecosystemItems: [
      ["Workspace", "A space to think and create."],
      ["Developer Platform", "Tools to build."],
      ["Fusion Core", "Connecting models and experiences."],
    ],
    evorianLabel: "05 — THE FOUNDATION",
    evorianTitle: <>Who is<br /><em>EVORIAN?</em></>,
    evorianCopy:
      "EVORIAN is an innovation ecosystem bringing together initiatives, technology, and creativity to build meaningful experiences with a vision for the future.",
    finalLabel: "06 — YOUR NEXT STEP",
    finalTitle: <>The next step<br /><em>starts here.</em></>,
    finalCopy: "Enter Kyorah and discover a new space to create.",
  },
};

function AnimatedTitle({ children }: { children: ReactNode }) {
  return <h2 className="reveal-title">{children}</h2>;
}

export function Landing() {
  const [language, setLanguage] = useState<Language>("pt-BR");
  const [active, setActive] = useState("manifesto");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const mobileMenuButtonRef = useRef<HTMLButtonElement>(null);
  const mobileMenuRef = useRef<HTMLElement>(null);

  const t = translations[language];

  useEffect(() => {
    document.documentElement.lang = language;

    const nodes = SECTION_IDS
      .map((id) => document.getElementById(id))
      .filter(Boolean) as HTMLElement[];

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort(
            (a, b) => b.intersectionRatio - a.intersectionRatio
          )[0];

        if (visible) setActive(visible.target.id);
      },
      {
        rootMargin: "-25% 0px -55% 0px",
        threshold: [0, 0.15, 0.35, 0.6],
      }
    );

    nodes.forEach((node) => observer.observe(node));

    return () => observer.disconnect();
  }, [language]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMobileMenuOpen(false);
        mobileMenuButtonRef.current?.focus();
      }
    }
    function handlePointerDown(event: PointerEvent) {
      const target = event.target;
      if (
        target instanceof Node &&
        !mobileMenuRef.current?.contains(target) &&
        !mobileMenuButtonRef.current?.contains(target)
      ) {
        setMobileMenuOpen(false);
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("pointerdown", handlePointerDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("pointerdown", handlePointerDown);
    };
  }, [mobileMenuOpen]);

  const toggleLanguage = () => {
    setLanguage((current) =>
      current === "pt-BR" ? "en-US" : "pt-BR"
    );
  };

  return (
    <main className="landing-page">
      <header className="site-header">
        <Link href="/" aria-label="Kyorah — início">
          <Brand />
        </Link>

        <nav className="site-nav" aria-label="Navegação principal">
          {SECTION_IDS.map((id, index) => (
            <a
              key={id}
              href={`#${id}`}
              className={`nav-link ${
                active === id ? "is-active" : ""
              }`}
            >
              {t.nav[index]}
            </a>
          ))}

          <button
            ref={mobileMenuButtonRef}
            type="button"
            className="language-glass"
            onClick={toggleLanguage}
            aria-label={
              language === "pt-BR"
                ? "Switch to English"
                : "Mudar para português"
            }
          >
            <Languages size={15} />
            <span>{language === "pt-BR" ? "BR" : "US"}</span>
            <span className="language-divider" />
            <span className="language-current">
              {language === "pt-BR" ? "PT" : "EN"}
            </span>
            <ChevronDown size={12} className="language-chevron" />
          </button>

          <Link href="/login" className="nav-login">
            {t.login} <ArrowUpRight size={14} />
          </Link>

          <Link href="/signup" className="nav-create">
            {t.signup} <ArrowUpRight size={14} />
          </Link>
        </nav>

        <button
          type="button"
          className="mobile-menu-toggle"
          onClick={() => setMobileMenuOpen((open) => !open)}
          aria-label={mobileMenuOpen ? "Fechar menu" : "Abrir menu"}
          aria-expanded={mobileMenuOpen}
          aria-controls="landing-mobile-menu"
        >
          {mobileMenuOpen ? <X size={19} /> : <Menu size={19} />}
        </button>

        <button
          type="button"
          className="mobile-language"
          onClick={toggleLanguage}
          aria-label="Change language"
        >
          <Languages size={17} />
          {language === "pt-BR" ? "BR" : "US"}
        </button>

        {mobileMenuOpen && (
          <nav ref={mobileMenuRef} id="landing-mobile-menu" className="mobile-nav-panel" aria-label="Navegação móvel">
            {SECTION_IDS.map((id, index) => (
              <a key={id} href={`#${id}`} onClick={() => setMobileMenuOpen(false)}>
                {t.nav[index]}
              </a>
            ))}
            <Link href="/login" onClick={() => setMobileMenuOpen(false)}>{t.login}</Link>
            <Link href="/signup" onClick={() => setMobileMenuOpen(false)}>{t.signup}</Link>
          </nav>
        )}
      </header>

      {/* 01 — HERO / GRADIENT ASCII */}
      <section id="top" className="hero-section visual-section visual-gradient-ascii">
        <div className="visual-background">
          <GradientASCII
            colors={["#1e3fd8", "#f6f8ff", "#a5d8ff", "#38bdf8"]}
            shape="horizon"
            characters=" .:-=+"
            cellSize={24}
            density={0.32}
            glyphOpacity={0.32}
            glow={0.08}
            depthOfField={0}
            flicker={0.06}
            softness={0.5}
            scale={1}
            flow={0.5}
            speed={0.55}
            gradientOpacity={0.48}
            grain={0.025}
            variation={0}
            mouseInteraction={false}
            scrambleRadius={0}
            clickEffect="none"
            intro={false}
            lightMode={false}
            dpr={undefined}
            style={{}}
          />
        </div>

        <div className="hero-atmosphere" />

        <div className="hero-content">
          <div className="eyebrow">
            <Sparkles size={14} />
            {t.heroEyebrow}
          </div>

          <p className="hero-kicker">{t.heroKicker}</p>

          <h1 className="hero-title">{t.heroTitle}</h1>

          <p className="hero-copy">{t.heroCopy}</p>

          <div className="hero-actions">
            <Link href="/signup" className="button-primary glow-blue">
              {t.signup} <ArrowUpRight size={16} />
            </Link>

            <a href="#manifesto" className="button-secondary">
              {t.explore} <ArrowDown size={15} />
            </a>
          </div>

          <div className="hero-signature">
            <span />
            OMNIA | APEIRONlabs — POWERED BY EVORIAN
            <span />
          </div>
        </div>

        <span className="hero-index">01 / 06</span>
      </section>

      {/* 02 — MANIFESTO */}
      <section
        id="manifesto"
        className="landing-section visual-section manifesto-section"
      >
        <div className="section-inner manifesto-grid">
          <div>
            <p className="section-overline">{t.manifestoLabel}</p>
            <AnimatedTitle>{t.manifestoTitle}</AnimatedTitle>
          </div>

          <div className="section-description">
            <p>{t.manifestoCopy}</p>
          </div>
        </div>

        <div className="fusion-core-block">
          <div className="fusion-wordmark">
            <KyorahWordmark variant="fusion" />
          </div>

          <div className="fusion-copy">
            <p className="section-overline">{t.fusionLabel}</p>
            <h3>{t.fusionTitle}</h3>
            <p>{t.fusionCopy}</p>
          </div>

          <Atom className="fusion-symbol" strokeWidth={1} />
        </div>
      </section>

      {/* 03 — MODELS */}
      <section
        id="models"
        className="landing-section visual-section models-section"
      >
        <div className="section-inner">
          <p className="section-overline">{t.modelsLabel}</p>

          <AnimatedTitle>{t.modelsTitle}</AnimatedTitle>

          <p className="section-lead">{t.modelsCopy}</p>

          <div className="model-list">
            {t.models.map(([number, name, edition, description]) => (
              <article className="model-row" key={number}>
                <span className="model-number">{number}</span>
                <h3>{name}</h3>
                <span className="model-edition">{edition}</span>
                <p>{description}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* 04 — ECOSYSTEM */}
      <section
        id="ecosystem"
        className="landing-section visual-section ecosystem-section"
      >
        <div className="section-inner ecosystem-layout">
          <div>
            <p className="section-overline">{t.ecosystemLabel}</p>

            <AnimatedTitle>{t.ecosystemTitle}</AnimatedTitle>

            <p className="section-lead">{t.ecosystemCopy}</p>
          </div>

          <div className="ecosystem-items">
            <div>
              <Layers3 />
              <span>
                <b>{t.ecosystemItems[0][0]}</b>
                <small>{t.ecosystemItems[0][1]}</small>
              </span>
            </div>

            <div>
              <Code2 />
              <span>
                <b>{t.ecosystemItems[1][0]}</b>
                <small>{t.ecosystemItems[1][1]}</small>
              </span>
            </div>

            <div>
              <Zap />
              <span>
                <b>{t.ecosystemItems[2][0]}</b>
                <small>{t.ecosystemItems[2][1]}</small>
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* 05 — EVORIAN */}
      <section
        id="evorian"
        className="landing-section visual-section evorian-section"
      >
        <div className="section-inner evorian-content">
          <p className="section-overline">{t.evorianLabel}</p>

          <AnimatedTitle>{t.evorianTitle}</AnimatedTitle>

          <p className="section-lead">{t.evorianCopy}</p>

          <div className="evorian-signature">
            CREATIVITY. INNOVATION. THE FUTURE.
          </div>
        </div>
      </section>

      {/* 06 — FINAL */}
      <section className="landing-section visual-section final-section">
        <div className="section-inner final-content">
          <p className="section-overline">{t.finalLabel}</p>

          <AnimatedTitle>{t.finalTitle}</AnimatedTitle>

          <p className="section-lead">{t.finalCopy}</p>

          <Link href="/signup" className="button-primary glow-blue">
            {t.signup} <ArrowUpRight size={16} />
          </Link>

          <div className="final-footer">
            <Brand />
            <span>OMNIA | APEIRONlabs — POWERED BY EVORIAN</span>
            <Link href="/login">{t.login}</Link>
          </div>
        </div>
      </section>
    </main>
  );
}
