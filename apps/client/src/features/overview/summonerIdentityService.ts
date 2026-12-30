import { useEffect, useState } from "react";
import type { LeagueSnapshot, RecentMatch } from "@leaguerift/game-bridge";
import { getHeroRankings } from "../../bridge";
import { buildHeroRankingCandidateIds } from "../hero-ranking/heroRankingCandidates";
import {
  buildSummonerIdentity,
  createLoadingSummonerIdentity,
  summonerIdentityInputSignature,
} from "./summonerIdentityBuilder";
import type {
  SummonerIdentityCardViewModel,
  SummonerIdentityDebugSnapshot,
} from "./summonerIdentity.types";

const identityCacheTtlMs = 5 * 60 * 1_000;
const identityCache = new Map<string, {
  expiresAt: number;
  signature: string;
  viewModel: SummonerIdentityCardViewModel;
  debug: SummonerIdentityDebugSnapshot;
}>();
let identityRequestGeneration = 0;

export interface UseSummonerIdentityInput {
  account?: LeagueSnapshot["account"];
  ranked: LeagueSnapshot["ranked"];
  matches: RecentMatch[];
  championNames?: ReadonlyMap<number, string>;
  championMastery?: LeagueSnapshot["championMastery"];
}

export function summonerIdentityCacheKey(region: string, puuid: string): string {
  return `identity:${region}:${puuid}`;
}

export function useSummonerIdentity(input: UseSummonerIdentityInput): SummonerIdentityCardViewModel | null {
  const { account, ranked, matches, championNames, championMastery } = input;
  const key = account?.puuid ? summonerIdentityCacheKey(account.region, account.puuid) : "";
  const signature = account
    ? summonerIdentityInputSignature({ account, ranked, matches, championNames, championMastery })
    : "";
  const loadingViewModel = createLoadingSummonerIdentity(account);
  const [viewModel, setViewModel] = useState<SummonerIdentityCardViewModel | null>(loadingViewModel);

  useEffect(() => {
    const requestId = ++identityRequestGeneration;
    if (!account?.puuid || !key) {
      setViewModel(null);
      return;
    }

    const cached = identityCache.get(key);
    if (cached && cached.expiresAt > Date.now() && cached.signature === signature) {
      setViewModel(cached.viewModel);
      publishDebugSnapshot(cached.debug);
      return;
    }

    const baseInput = {
      account,
      ranked,
      matches,
      championNames,
      championMastery,
      allowMockRanking: import.meta.env.DEV,
    } as const;
    const base = buildSummonerIdentity({ ...baseInput, heroRankings: [] });
    const rankingChampionIds = buildHeroRankingCandidateIds(
      matches.slice(0, 20).map((match) => match.championId),
      championMastery?.topChampions.slice(0, 8).map((entry) => entry.championId),
      { limit: 6 },
    );
    const partialViewModel: SummonerIdentityCardViewModel = {
      ...base.viewModel,
      partialLoading: rankingChampionIds.length > 0,
    };
    if (requestId !== identityRequestGeneration) return;
    setViewModel(partialViewModel);
    publishDebugSnapshot(base.debug);

    if (!rankingChampionIds.length) {
      saveIdentityCache(key, signature, base.viewModel, base.debug);
      return;
    }

    let disposed = false;
    void getHeroRankings({
      gameName: account.gameName,
      tagLine: account.tagLine,
      championIds: rankingChampionIds,
      region: account.region,
      platformId: account.sgpServerId,
      stopOnFirst: true,
    }).then((heroRankings) => {
      if (disposed || requestId !== identityRequestGeneration) return;
      const result = buildSummonerIdentity({ ...baseInput, heroRankings });
      saveIdentityCache(key, signature, result.viewModel, result.debug);
      setViewModel(result.viewModel);
      publishDebugSnapshot(result.debug);
    }).catch(() => {
      if (disposed || requestId !== identityRequestGeneration) return;
      saveIdentityCache(key, signature, base.viewModel, base.debug);
      setViewModel(base.viewModel);
      publishDebugSnapshot(base.debug);
    });

    return () => {
      disposed = true;
    };
  }, [key, signature]);

  if (!key || !account?.puuid) return null;
  if (!viewModel || viewModel.summonerKey !== `${account.region}:${account.puuid}`) return loadingViewModel;
  return {
    ...viewModel,
    identity: {
      ...viewModel.identity,
      gameName: account.gameName,
      tagLine: account.tagLine ?? "",
      profileIconId: account.profileIconId ?? 0,
      summonerLevel: account.summonerLevel ?? 0,
    },
  };
}

function saveIdentityCache(
  key: string,
  signature: string,
  viewModel: SummonerIdentityCardViewModel,
  debug: SummonerIdentityDebugSnapshot,
) {
  identityCache.set(key, {
    signature,
    viewModel,
    debug,
    expiresAt: Date.now() + identityCacheTtlMs,
  });
}

function publishDebugSnapshot(debug: SummonerIdentityDebugSnapshot) {
  if (!import.meta.env.DEV || typeof window === "undefined") return;
  const debugWindow = window as Window & {
    __LR_DEBUG__?: Record<string, unknown>;
  };
  debugWindow.__LR_DEBUG__ = {
    ...debugWindow.__LR_DEBUG__,
    summonerIdentity: debug,
  };
}

export function clearSummonerIdentityCache() {
  identityCache.clear();
}
