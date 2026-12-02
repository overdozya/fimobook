package com.fimobook.backend.tool;

import java.io.IOException;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Service;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@Service
public class PrimeExchangeService {

    private final PrimeExchangeRepository repository;
    private final List<Rule> rules;

    public PrimeExchangeService(JsonMapper jsonMapper, PrimeExchangeRepository repository) {
        this.repository = repository;
        this.rules = loadRules(jsonMapper);
    }

    public List<PrimeExchangeEntry> entries() {
        Map<Key, PrimeExchangeRepository.MarketPlayer> market = new HashMap<>();
        for (int level : List.of(7, 10)) {
            List<Long> cids = rules.stream()
                    .filter(rule -> rule.enhancementLevel() == level)
                    .map(Rule::cid)
                    .distinct()
                    .toList();
            for (var player : repository.findMarketPlayers(cids, level)) {
                market.put(new Key(player.cid(), level), player);
            }
        }

        List<PrimeExchangeEntry> result = new ArrayList<>();
        for (Rule rule : rules) {
            var player = market.get(new Key(rule.cid(), rule.enhancementLevel()));
            if (player == null) continue;
            long perToken = rule.tokenCount() == 0 ? 0 : player.price() / rule.tokenCount();
            result.add(new PrimeExchangeEntry(
                    player.cid(), player.playerName(), player.ovr(), player.position(),
                    player.playerImage(), player.backgroundImage(), rule.enhancementLevel(),
                    rule.group(), rule.tokenCount(), rule.playerClass(), player.price(), perToken));
        }
        result.sort(Comparator
                .comparingLong((PrimeExchangeEntry entry) -> entry.pricePerToken() <= 0 ? Long.MAX_VALUE : entry.pricePerToken())
                .thenComparing(PrimeExchangeEntry::price)
                .thenComparing(PrimeExchangeEntry::cid));
        return result;
    }

    private List<Rule> loadRules(JsonMapper jsonMapper) {
        var resource = new ClassPathResource("data/prime-exchange-rules.json");
        try (var input = resource.getInputStream()) {
            JsonNode root = jsonMapper.readTree(input);
            List<Rule> loaded = new ArrayList<>();
            for (JsonNode node : root.path("rules")) {
                loaded.add(new Rule(
                        node.path("cid").asLong(),
                        node.path("enhancementLevel").asInt(),
                        node.path("group").asString(),
                        node.path("tokenCount").asInt(),
                        node.path("playerClass").asString("")));
            }
            if (loaded.isEmpty()) throw new IllegalStateException("프라임 교환 규칙이 비어 있습니다.");
            return List.copyOf(loaded);
        } catch (IOException error) {
            throw new IllegalStateException("프라임 교환 규칙을 읽을 수 없습니다.", error);
        }
    }

    private record Rule(long cid, int enhancementLevel, String group, int tokenCount, String playerClass) {}
    private record Key(long cid, int enhancementLevel) {}
}
