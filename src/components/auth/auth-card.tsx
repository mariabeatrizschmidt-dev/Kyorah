import Link from "next/link";
import { ArrowLeft, ArrowUpRight, Sparkles } from "lucide-react";
import { Brand } from "@/components/brand";
import { AuthBackground } from "@/components/auth/auth-background";
import { AuthSubmitButton } from "@/components/auth/auth-submit-button";
import { InlineNotice } from "@/components/ui/inline-notice";
import { signInWithGoogle } from "@/app/actions/auth";

const authErrors: Record<string, string> = {
  auth_not_configured: "O acesso com Google ainda não está configurado neste ambiente.",
  database_not_configured: "Não foi possível preparar sua conta. Tente novamente mais tarde.",
  OAuthSignin: "Não foi possível iniciar o acesso com Google. Tente novamente.",
  OAuthCallback: "O retorno do Google não foi concluído. Tente entrar novamente.",
  OAuthAccountNotLinked: "Esta conta não pôde ser vinculada. Use a conta Google original.",
  AccessDenied: "O acesso foi cancelado ou não foi autorizado.",
  Configuration: "O acesso está temporariamente indisponível.",
  Default: "Não foi possível concluir o acesso. Tente novamente.",
};

export function AuthCard({
  mode,
  error,
}: {
  mode: "login" | "signup";
  error?: string;
}) {
  const isSignup = mode === "signup";
  const missingOAuth = !process.env.AUTH_GOOGLE_ID || !process.env.AUTH_GOOGLE_SECRET;
  const missingAuthSecret = !process.env.AUTH_SECRET;
  const missingDatabase = !process.env.DATABASE_URL;
  const authError = error ? authErrors[error] ?? authErrors.Default : null;
  const configurationError = missingOAuth
    ? "O acesso com Google está indisponível neste ambiente."
    : missingAuthSecret
      ? "Não foi possível preparar sua sessão. Tente novamente mais tarde."
      : missingDatabase
        ? "Não foi possível preparar sua conta. Tente novamente mais tarde."
        : null;

  return (
    <main className="auth-page">
      <AuthBackground />
      <Link href="/" className="auth-back">
        <ArrowLeft size={15} /> Voltar à Kyorah
      </Link>

      <div className="auth-layout">
        <section className="auth-presentation" aria-label="Sobre a Kyorah">
          <Brand />
          <p className="auth-overline"><Sparkles size={13} aria-hidden="true" /> INTELIGÊNCIA EM UM NOVO FLUXO</p>
          <h1>{isSignup ? <>Suas ideias.<br /><span>Em movimento.</span></> : <>Um espaço para<br /><span>pensar além.</span></>}</h1>
          <p className="auth-presentation-copy">
            Um espaço unificado para pensar, criar e desenvolver com inteligência artificial.
          </p>
          <div className="auth-presentation-signature">
            <span className="auth-signal" aria-hidden="true" />
            KYORAH EXODUM <span>/</span> INTELLIGENCE WORKSPACE
          </div>
        </section>

        <section className="auth-card" aria-labelledby="auth-title">
          <div className="auth-card-heading">
            <span className="auth-card-index">01 <span>/</span> 02</span>
            <span className="auth-mark" aria-hidden="true"><Sparkles size={16} /></span>
          </div>
          <p className="auth-overline">{isSignup ? "COMECE POR AQUI" : "BEM-VINDO DE VOLTA"}</p>
          <h2 id="auth-title">
            {isSignup ? (
              <>Criar sua <span>conta</span></>
            ) : (
              <>Entrar na <span>Kyorah</span></>
            )}
          </h2>
          <p className="auth-subtitle">
            {isSignup
              ? "Uma conta para acessar seu espaço de inteligência e criação."
              : "Continue sua jornada de inteligência e criação."}
          </p>

          {(authError || configurationError) && (
            <InlineNotice tone="error">{authError ?? configurationError}</InlineNotice>
          )}

          {!missingOAuth && !missingAuthSecret && !missingDatabase && (
            <>
              <div className="auth-provider-intro">
                <span className="auth-provider-line" aria-hidden="true" />
                <span>Acesse com sua conta Google</span>
                <span className="auth-provider-line" aria-hidden="true" />
              </div>
              <form action={signInWithGoogle} className="auth-form">
                <AuthSubmitButton label={isSignup ? "Criar conta com Google" : "Continuar com Google"} />
              </form>
            </>
          )}

          <div className="auth-switch">
            {isSignup ? (
              <>Já possui uma conta? <Link href="/login">Fazer login <ArrowUpRight size={13} /></Link></>
            ) : (
              <>Ainda não tem uma conta? <Link href="/signup">Criar conta <ArrowUpRight size={13} /></Link></>
            )}
          </div>
          <p className="auth-provider-footnote">ACESSO SEGURO POR AUTENTICAÇÃO GOOGLE</p>
        </section>
      </div>

      <footer className="auth-footer">OMNIA | APEIRONlabs — POWERED BY EVORIAN</footer>
    </main>
  );
}
