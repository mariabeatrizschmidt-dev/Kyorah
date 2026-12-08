export function getNoticeTone(message) {
  const normalized = message.toLocaleLowerCase("pt-BR");

  if (/copiado|interrompida|resposta parcial foi preservada/.test(normalized)) {
    return "success";
  }
  if (/não está disponível no seu plano|não inclui este modelo|sem permissão/.test(normalized)) {
    return "blocked";
  }
  if (/limite|cota|crédito|arquivo|tamanho total/.test(normalized)) {
    return "warning";
  }
  if (/não foi possível|indisponível|não está disponível|não foi localizado/.test(normalized)) {
    return "error";
  }
  return "info";
}
