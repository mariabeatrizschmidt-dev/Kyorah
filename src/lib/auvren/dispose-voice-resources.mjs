export async function disposeVoiceResources(resources) {
  if (resources.disposed) return;
  resources.disposed = true;

  let firstError;
  const attempt = (operation) => {
    try {
      operation();
    } catch (error) {
      firstError ??= error;
    }
  };

  if (resources.connectAbortController) {
    attempt(() => resources.connectAbortController.abort());
  }
  if (resources.session) attempt(() => resources.session.close());

  const graph = resources.audioGraph;
  if (graph) {
    graph.worklet.port.onmessage = null;
    for (const track of graph.stream.getTracks()) {
      attempt(() => track.removeEventListener("ended", graph.microphoneTrackEnded));
      attempt(() => {
        track.onended = null;
      });
      attempt(() => track.stop());
    }
    for (const source of graph.playbackSources) {
      source.onended = null;
      attempt(() => source.stop());
      attempt(() => source.disconnect());
    }
    graph.playbackSources.clear();
    attempt(() => graph.microphoneSource.disconnect());
    attempt(() => graph.worklet.disconnect());
    attempt(() => graph.silentGain.disconnect());
    attempt(() => graph.speakerAnalyser.disconnect());
    if (graph.context.state !== "closed") {
      try {
        await graph.context.close();
      } catch (error) {
        firstError ??= error;
      }
    }
  }

  if (firstError) throw firstError;
}
