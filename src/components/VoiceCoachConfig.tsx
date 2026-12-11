/**
 * Configuration du coach VOCAL (partagée page Config + Config V2).
 *
 * Par défaut « = modèle d'analyse » : le coach vocal utilise le fournisseur, la
 * clé et le modèle de l'analyse. En désactivant l'interrupteur, on peut choisir :
 *  - un autre MODÈLE du même fournisseur (plus rapide) → réutilise la clé ;
 *  - un autre FOURNISSEUR → avec sa propre clé API (stockée séparément) et son
 *    propre modèle (utile pour un modèle gratuit type OpenRouter).
 * Les modèles du fournisseur vocal sont sondés indépendamment.
 */

import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { Cpu, Globe } from "lucide-react";
import { useAppStore } from "@/stores/app";
import { getProvider } from "@/lib/ai/providers";
import { findOllamaModel } from "@/lib/ai/providers/ollama";
import { useModelList } from "@/lib/ai/useModelList";
import { Switch } from "@/components/ui/switch";
import { HelpTip, Tip } from "@/components/ui/tooltip";
import { AiModelPicker } from "@/components/AiModelPicker";
import { ProviderTabs } from "@/components/ProviderIcon";

export function VoiceCoachConfig() {
  const { t } = useTranslation();
  const aiProvider = useAppStore((s) => s.aiProvider);
  const aiModel = useAppStore((s) => s.aiModel);
  const aiVoiceProvider = useAppStore((s) => s.aiVoiceProvider);
  const aiVoiceModel = useAppStore((s) => s.aiVoiceModel);
  const setAIVoiceProvider = useAppStore((s) => s.setAIVoiceProvider);
  const setAIVoiceModel = useAppStore((s) => s.setAIVoiceModel);
  const aiProviderList = useAppStore((s) => s.aiProviderList);
  const aiCustomProviders = useAppStore((s) => s.aiCustomProviders);

  // « = analyse » quand ni fournisseur ni modèle vocal spécifiques.
  const same = aiVoiceProvider === "" && aiVoiceModel === "";
  const voiceProviderId = aiVoiceProvider || aiProvider;
  const voiceProvider = getProvider(voiceProviderId);
  // La clé est PAR fournisseur (cartes de la section Fournisseurs) : plus de
  // clé vocale dédiée à saisir ici.
  const voiceKey = useAppStore((s) => s.aiProviderKeys[voiceProviderId] ?? "");

  const { models, refresh } = useModelList(voiceProviderId, voiceKey, !same);
  useEffect(() => {
    if (voiceProviderId !== "ollama" || !models) return;
    const state = useAppStore.getState();
    if ((state.aiVoiceProvider || state.aiProvider) !== voiceProviderId) return;
    if (state.aiVoiceModel && !findOllamaModel(models, state.aiVoiceModel)) {
      void state.setAIVoiceModel("");
    }
  }, [models, voiceProviderId]);

  const toggleSame = (checked: boolean) => {
    if (checked) {
      void setAIVoiceProvider("");
      void setAIVoiceModel("");
    } else if (aiProvider === "ollama") {
      // Affiche le sélecteur même si aucun modèle d'analyse n'a été choisi.
      void setAIVoiceProvider(aiProvider);
    } else {
      // On révèle la config : par défaut même fournisseur, modèle = analyse.
      void setAIVoiceModel(aiModel);
    }
  };

  const onProviderChange = (id: string) => {
    if (id === "ollama" && id === voiceProviderId) return;
    if (id === aiProvider && id !== "ollama") {
      // Retour au fournisseur d'analyse → hérite de la clé, modèle = analyse.
      void setAIVoiceProvider("");
      void setAIVoiceModel(aiModel);
    } else {
      void setAIVoiceProvider(id);
      void setAIVoiceModel(""); // à choisir dans le nouveau fournisseur
    }
  };

  return (
    <>
      <div className="flex items-center justify-between gap-3 py-2">
        <div className="flex items-center gap-2">
          <Cpu className="h-4 w-4 text-muted-foreground" />
          <div>
            <div className="text-sm font-medium"><HelpTip content={t("config.aiVoiceModelTip")}>{t("config.aiVoiceModel")}</HelpTip></div>
            <div className="text-xs text-muted-foreground/70">
              {t("config.aiVoiceModelHint")}
            </div>
            {/* L'IA réellement utilisée, dite en clair (pas seulement le nom du modèle). */}
            {same && (
              <div className="mt-0.5 text-xs text-muted-foreground">
                {t("config.aiVoiceModelUsing", {
                  model: `${getProvider(aiProvider)?.name ?? aiProvider} · ${aiModel || "—"}`,
                })}
              </div>
            )}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span className="whitespace-nowrap text-xs text-muted-foreground">
            {t("config.aiVoiceModelSame")}
          </span>
          <Switch checked={same} onCheckedChange={toggleSame} />
        </div>
      </div>

      {!same && (
        <div className="ml-6 space-y-2.5 border-l border-primary/10 pl-3 pb-2">
          {/* Fournisseur vocal */}
          <div className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-1.5 text-sm">
              <Tip content={t("config.aiVoiceProviderTip")} side="right">
                <span className="cursor-help text-muted-foreground">
                  <Globe className="h-3.5 w-3.5" />
                </span>
              </Tip>
              <HelpTip content={t("config.aiVoiceProviderTip")}>{t("config.aiVoiceProvider")}</HelpTip>
            </span>
            <ProviderTabs
              value={voiceProviderId}
              onChange={onProviderChange}
              ariaLabel={t("config.aiVoiceProvider")}
              className="justify-end"
              // Seuls les fournisseurs CONFIGURÉS (cartes) sont proposés — leur
              // clé est déjà saisie sur leur carte, rien à re-saisir ici.
              options={[
                ...aiProviderList.map((id) => ({
                  id,
                  name: getProvider(id)?.name ?? id,
                })),
                ...aiCustomProviders.map((d) => ({
                  id: d.id,
                  name: d.name || d.baseUrl,
                  baseUrl: d.baseUrl,
                })),
              ]}
            />
          </div>

          {/* Modèle vocal (sondé chez le fournisseur vocal) */}
          <div className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-1.5 text-sm">
              <Tip content={t("config.aiModelTip")} side="right">
                <span className="cursor-help text-muted-foreground">
                  <Cpu className="h-3.5 w-3.5" />
                </span>
              </Tip>
              <HelpTip content={t("config.aiModelTip")}>{t("config.aiVoiceModelPick")}</HelpTip>
            </span>
            <AiModelPicker
              provider={voiceProvider}
              models={models}
              value={aiVoiceModel}
              onChange={(v) => void setAIVoiceModel(v)}
              onRefresh={() => void refresh()}
            />
          </div>
        </div>
      )}
    </>
  );
}
