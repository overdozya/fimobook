package com.fimobook.backend.squad;

import java.util.List;
import java.util.Map;
import java.util.Set;

import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/squads")
public class SquadController {

    public static final int MAX_SAVED_SQUADS = 4;

    public record SquadSlotRequest(String slotId, long cid, Integer evolutionLevel, Integer trainingLevel,
            Map<String, Integer> skillLevels, List<String> configuredPlayStyles) {
        public SquadSlotRequest(String slotId, long cid) {
            this(slotId, cid, 0, 0, Map.of(), List.of());
        }

        public SquadSlotRequest(String slotId, long cid, Integer evolutionLevel) {
            this(slotId, cid, evolutionLevel, 0, Map.of(), List.of());
        }

        public SquadSlotRequest(String slotId, long cid, Integer evolutionLevel,
                Map<String, Integer> skillLevels, List<String> configuredPlayStyles) {
            this(slotId, cid, evolutionLevel, 0, skillLevels, configuredPlayStyles);
        }

        public int normalizedEvolutionLevel() {
            return evolutionLevel == null ? 0 : evolutionLevel;
        }

        public int normalizedTrainingLevel() {
            return trainingLevel == null ? 0 : trainingLevel;
        }

        public Map<String, Integer> normalizedSkillLevels() {
            return skillLevels == null ? Map.of() : skillLevels;
        }

        public List<String> normalizedPlayStyles() {
            return configuredPlayStyles == null ? List.of() : configuredPlayStyles;
        }
    }

    public record SquadSaveRequest(String name, String formationId, String visibility, List<SquadSlotRequest> players,
            Long expectedRevision) {
        public SquadSaveRequest(String name, String formationId, String visibility, List<SquadSlotRequest> players) {
            this(name, formationId, visibility, players, null);
        }
        public List<SquadSlotRequest> normalizedPlayers() {
            return players == null ? List.of() : players;
        }
    }

    private static final Set<String> SLOT_IDS = Set.of(
            "gk", "lb", "cb1", "cb2", "rb", "cm1", "cdm", "cm2", "lw", "st", "rw");

    private final SquadRepository repository;

    public SquadController(SquadRepository repository) {
        this.repository = repository;
    }

    @GetMapping("/me")
    public List<SquadRepository.SquadPlayer> getLegacy(Authentication authentication) {
        return repository.findDefault(userId(authentication));
    }

    @PutMapping("/me")
    public List<SquadRepository.SquadPlayer> saveLegacy(@RequestBody List<SquadSlotRequest> slots,
            Authentication authentication) {
        validateSlots(slots);
        return repository.saveDefault(userId(authentication), slots);
    }

    @GetMapping
    public List<SquadRepository.SavedSquad> getAll(Authentication authentication) {
        return repository.findAll(userId(authentication));
    }

    @PutMapping("/{slotNumber}")
    public SquadRepository.SavedSquad save(@PathVariable int slotNumber, @RequestBody SquadSaveRequest request,
            Authentication authentication) {
        if (slotNumber < 1 || slotNumber > MAX_SAVED_SQUADS) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "스쿼드는 최대 4개까지 저장할 수 있습니다.");
        }
        String name = request.name() == null ? "" : request.name().trim();
        String formationId = request.formationId() == null ? "" : request.formationId().trim();
        if (name.isEmpty() || name.length() > 100) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "스쿼드 이름은 1자 이상 100자 이내입니다.");
        }
        if (formationId.isEmpty() || formationId.length() > 50) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "포메이션이 올바르지 않습니다.");
        }
        String visibility = request.visibility() == null ? "PUBLIC" : request.visibility().trim().toUpperCase();
        if (!Set.of("PRIVATE", "PUBLIC").contains(visibility)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "스쿼드 공개 설정이 올바르지 않습니다.");
        }
        validateSlots(request.normalizedPlayers());
        if (request.expectedRevision() != null && request.expectedRevision() < 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "스쿼드 저장 버전이 올바르지 않습니다.");
        }
        return repository.save(userId(authentication), slotNumber, name, formationId, visibility,
                request.normalizedPlayers(), request.expectedRevision());
    }

    private void validateSlots(List<SquadSlotRequest> slots) {
        if (slots.stream().anyMatch(slot -> slot.slotId() == null || !SLOT_IDS.contains(slot.slotId()))) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "알 수 없는 스쿼드 슬롯입니다.");
        }
        if (slots.stream().anyMatch(slot -> slot.normalizedEvolutionLevel() < 0 || slot.normalizedEvolutionLevel() > 15)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "진화 등급은 0진부터 15진까지입니다.");
        }
        if (slots.stream().anyMatch(slot -> slot.normalizedTrainingLevel() < 0 || slot.normalizedTrainingLevel() > 10)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "훈련은 0부터 10까지입니다.");
        }
        if (slots.stream().anyMatch(slot -> slot.normalizedSkillLevels().size() > 6
                || slot.normalizedSkillLevels().values().stream().anyMatch(level -> level == null || level < 0 || level > 15)
                || slot.normalizedSkillLevels().values().stream().mapToInt(Integer::intValue).sum() > slot.normalizedEvolutionLevel())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "스킬 포인트 설정이 진화 등급 범위를 벗어났습니다.");
        }
        if (slots.stream().anyMatch(slot -> slot.normalizedPlayStyles().size() > 12)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "플레이스타일 슬롯 설정이 올바르지 않습니다.");
        }
    }

    private long userId(Authentication authentication) {
        return (Long) authentication.getPrincipal();
    }
}
