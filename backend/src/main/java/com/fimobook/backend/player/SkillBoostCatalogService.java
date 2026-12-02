package com.fimobook.backend.player;

import com.fimobook.backend.web.AssetUrlResolver;

import java.io.IOException;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Service;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

@Service
public class SkillBoostCatalogService {

    private final AssetUrlResolver assetUrlResolver;
    private final JsonMapper jsonMapper;
    private final Map<String, JsonNode> skillsById = new HashMap<>();
    private final Map<String, JsonNode> stylesById = new HashMap<>();
    private final Map<String, ArrayNode> trainingByPosition = new HashMap<>();
    private final Set<String> potentialPositionSkillIds = new HashSet<>();
    private ArrayNode attachablePlayStyles;

    public SkillBoostCatalogService(JsonMapper jsonMapper, AssetUrlResolver assetUrlResolver) {
        this.jsonMapper = jsonMapper;
        this.assetUrlResolver = assetUrlResolver;
        loadCatalog();
    }

    public JsonNode enrich(JsonNode player) {
        if (!(player instanceof ObjectNode object)) return player;
        object.set("skillBoosts", definitionsFor(
                player.path("skillInfo"), player.path("skillStyleId").asString("")));
        object.set("trainingLevels", trainingLevelsFor(player.path("position").asString("")));
        return object;
    }

    public ArrayNode trainingLevelsFor(String position) {
        ArrayNode result = jsonMapper.createArrayNode();
        JsonNode levels = trainingByPosition.get(trainingPosition(position));
        if (levels == null) return result;
        for (JsonNode level : levels) {
            ObjectNode copy = ((ObjectNode) level).deepCopy();
            String iconUrl = copy.path("iconUrl").asString("");
            if (!iconUrl.isBlank()) copy.put("iconUrl", assetUrlResolver.resolve(iconUrl));
            result.add(copy);
        }
        return result;
    }

    public ArrayNode definitionsFor(JsonNode skillInfo) {
        return definitionsFor(skillInfo, "");
    }

    public ArrayNode definitionsFor(JsonNode skillInfo, String styleId) {
        ArrayNode boosts = jsonMapper.createArrayNode();
        JsonNode styleSlots = stylesById.get(styleId);
        if (skillInfo.isArray()) {
            for (JsonNode selected : skillInfo) {
                JsonNode catalogSkill = skillsById.get(selected.path("id").asString());
                if (catalogSkill instanceof ObjectNode definition) {
                    ObjectNode copy = definition.deepCopy();
                    String iconUrl = copy.path("iconUrl").asString("");
                    if (!iconUrl.isBlank()) copy.put("iconUrl", assetUrlResolver.resolve(iconUrl));
                    copy.put("selectedLevel", selected.path("lv").asInt(0));
                    if (styleSlots != null) {
                        for (JsonNode slot : styleSlots) {
                            if (slot.path("id").asString().equals(selected.path("id").asString())
                                    && slot.has("prerequisite")) {
                                copy.set("prerequisite", slot.path("prerequisite").deepCopy());
                                break;
                            }
                        }
                    }
                    boosts.add(copy);
                }
            }
        }
        return boosts;
    }

    public boolean canUnlockPotentialPosition(JsonNode skillIds) {
        if (!skillIds.isArray()) return false;
        for (JsonNode skillId : skillIds) {
            if (potentialPositionSkillIds.contains(skillId.asString())) return true;
        }
        return false;
    }

    public List<String> potentialPositionSkillIds() {
        return potentialPositionSkillIds.stream().sorted().toList();
    }

    public List<FilterOption> filterOptions(List<String> availableIds) {
        Set<String> available = Set.copyOf(availableIds);
        Map<String, SkillFilterGroup> groups = new LinkedHashMap<>();
        for (JsonNode skill : skillsById.values().stream()
                .sorted(java.util.Comparator.comparing(node -> node.path("id").asString()))
                .toList()) {
            String id = skill.path("id").asString();
            if (!available.contains(id)) continue;
            String rawName = skill.path("name").asString(id);
            String category = skill.path("category").asString("");
            String name = rawName.replaceFirst("^\\[[^]]+\\]\\s*", "");
            String rawIcon = skill.path("iconUrl").asString("");
            String iconKey = rawIcon.replaceFirst("_[0-2](\\.png)$", "$1");
            String groupKey = category + "|" + name + "|" + iconKey;
            groups.computeIfAbsent(groupKey,
                    ignored -> new SkillFilterGroup(category, name, rawIcon)).ids().add(id);
        }
        return groups.values().stream()
                .map(group -> new FilterOption(
                        group.ids().stream().sorted().collect(Collectors.joining(",")),
                        group.category().equals("BASE") ? group.name() : group.category() + " · " + group.name(),
                        assetUrlResolver.resolve(group.iconUrl())))
                .sorted(java.util.Comparator.comparing(FilterOption::name))
                .toList();
    }

    public ArrayNode attachablePlayStyles() {
        ArrayNode result = jsonMapper.createArrayNode();
        for (JsonNode playStyle : attachablePlayStyles) {
            ObjectNode copy = ((ObjectNode) playStyle).deepCopy();
            String icon = copy.path("icon").asString("");
            copy.remove("icon");
            copy.put("imageUrl", assetUrlResolver.resolve(
                    "https://fco.vod.nexoncdn.co.kr/jade_assets/playstyle/playstyle_64/" + icon + ".png"));
            result.add(copy);
        }
        return result;
    }

    private void loadCatalog() {
        var resource = new ClassPathResource("data/skill-boosts.json");
        try (var input = resource.getInputStream()) {
            JsonNode root = jsonMapper.readTree(input);
            for (JsonNode skill : root.path("skills")) {
                String id = skill.path("id").asString();
                skillsById.put(id, skill);
                for (JsonNode level : skill.path("levels")) {
                    if (level.path("unlocksPotentialPosition").asBoolean(false)) {
                        potentialPositionSkillIds.add(id);
                        break;
                    }
                }
            }
            root.path("styles").forEachEntry((styleId, slots) -> stylesById.put(styleId, slots));
            attachablePlayStyles = (ArrayNode) root.path("attachablePlayStyles").deepCopy();
            for (JsonNode training : root.path("training")) {
                String position = training.path("position").asString();
                trainingByPosition.computeIfAbsent(position, ignored -> jsonMapper.createArrayNode()).add(training);
            }
        } catch (IOException error) {
            throw new IllegalStateException("공식 스킬부스트 카탈로그를 읽을 수 없습니다.", error);
        }
    }

    private String trainingPosition(String rawPosition) {
        String position = rawPosition.replaceAll("[0-9]", "");
        return switch (position) {
            case "LW", "RW" -> "LW / RW";
            case "LM", "RM" -> "LW / RM";
            case "LB", "RB" -> "LB / RB";
            case "LWB", "RWB" -> "LWB / RWB";
            case "LF", "RF" -> "CF";
            default -> position;
        };
    }

    private record SkillFilterGroup(String category, String name, String iconUrl,
                                    java.util.List<String> ids) {
        private SkillFilterGroup(String category, String name, String iconUrl) {
            this(category, name, iconUrl, new java.util.ArrayList<>());
        }
    }
}
