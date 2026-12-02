import { Image } from 'expo-image';
import { useMemo, useState } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors, spacing } from '@/constants/theme';
import { resolveApiResourceUrl } from '@/services/api';

import type { FilterOption, PlayerFilterMetadata, PlayerSearchFilters } from './types';

const POSITION_GROUPS = [
  { label: '공격', positions: ['ST', 'LW', 'RW', 'LF', 'CF', 'RF'] },
  { label: '미드', positions: ['CAM', 'LM', 'CM', 'RM', 'CDM'] },
  { label: '수비', positions: ['LWB', 'LB', 'CB', 'RB', 'RWB', 'GK'] },
] as const;
const POSITIONS: FilterOption[] = POSITION_GROUPS.flatMap((group) => (
  group.positions.map((id) => ({ id, imageUrl: null, name: id }))
));
const BODY_TYPE_OPTIONS: FilterOption[] = [
  '마름',
  '보통',
  '건장',
  '마름(고유)',
  '보통(고유)',
  '건장(고유)',
].map((name) => ({ id: name, imageUrl: null, name }));

const FOOT_OPTIONS = [
  { id: 'right', name: '오른발' },
  { id: 'left', name: '왼발' },
  { id: 'both', name: '양발' },
] as const;
const WEAK_FOOT_OPTIONS = [
  { id: '1', name: '1성' },
  { id: '2', name: '2성' },
  { id: '3', name: '3성' },
  { id: '4', name: '4성' },
  { id: '5', name: '양발' },
] as const;

const WORK_RATE_OPTIONS = [
  { id: '8', name: '높음/높음' },
  { id: '6', name: '높음/보통' },
  { id: '7', name: '높음/낮음' },
  { id: '2', name: '보통/높음' },
  { id: '0', name: '보통/보통' },
  { id: '1', name: '보통/낮음' },
  { id: '5', name: '낮음/높음' },
  { id: '3', name: '낮음/보통' },
  { id: '4', name: '낮음/낮음' },
] as const;
const STAMINA_OPTIONS = [
  { id: '6', name: '3칸' },
  { id: '7', name: '3.5칸' },
  { id: '8', name: '4칸' },
  { id: '9', name: '4.5칸' },
  { id: '10', name: '5칸' },
] as const;
const SKILL_MOVE_OPTIONS = [
  { id: '1', name: '1성' },
  { id: '2', name: '2성' },
  { id: '3', name: '3성' },
  { id: '4', name: '4성' },
  { id: '5', name: '5성' },
] as const;

const EVOLUTION_ASSET_ROOT = '/api/assets/fco.vod.nexoncdn.co.kr/jade_assets/ui/element/playercard/CraftingIcon';
const PRICE_LEVELS: FilterOption[] = Array.from({ length: 16 }, (_, level) => ({
  id: String(level),
  imageUrl: `${EVOLUTION_ASSET_ROOT}/CRAFTING_ICON_LV_${level}__KR.png`,
  name: `${level}진화`,
}));
const FILTER_TEXT = '#FFFFFF';
const FILTER_HINT_TEXT = '#EDF0F3';
const SELECTED_BACKGROUND = 'rgba(98, 229, 139, 0.14)';
const SELECTED_BORDER = 'rgba(98, 229, 139, 0.38)';
const SELECTED_TEXT = '#E3ECE6';
const SELECTED_MARK = '#BEE4CB';
const SELECTED_BADGE_BACKGROUND = 'rgba(98, 229, 139, 0.16)';

type SelectorKey =
  | 'position'
  | 'classId'
  | 'leagueId'
  | 'teamId'
  | 'nationId'
  | 'traitId'
  | 'playStyleId'
  | 'skillMoveName'
  | 'bodyType'
  | 'skillBoostId'
  | 'priceLevel';

type OptionLayout = 'classGrid' | 'visualGrid' | 'compactGrid' | 'wideGrid' | 'list';

interface SelectorDefinition {
  key: SelectorKey;
  label: string;
  layout: OptionLayout;
  placeholder?: string;
  searchable?: boolean;
}

const SELECTORS: SelectorDefinition[] = [
  { key: 'classId', label: '클래스', layout: 'classGrid', placeholder: '클래스 검색', searchable: true },
  { key: 'position', label: '포지션', layout: 'compactGrid' },
  { key: 'leagueId', label: '리그', layout: 'visualGrid', placeholder: '리그 검색', searchable: true },
  { key: 'teamId', label: '클럽', layout: 'visualGrid', placeholder: '클럽 검색', searchable: true },
  { key: 'nationId', label: '국적', layout: 'visualGrid', placeholder: '국가 검색', searchable: true },
  { key: 'traitId', label: '특성', layout: 'wideGrid', placeholder: '특성 검색', searchable: true },
  { key: 'playStyleId', label: '플레이스타일', layout: 'visualGrid', placeholder: '플레이스타일 검색', searchable: true },
  { key: 'skillMoveName', label: '고유 개인기', layout: 'wideGrid', placeholder: '고유 개인기 검색', searchable: true },
  { key: 'skillBoostId', label: '스킬부스트', layout: 'visualGrid', placeholder: '스킬부스트 검색', searchable: true },
  { key: 'bodyType', label: '체형', layout: 'compactGrid' },
];

interface Props {
  embedded?: boolean;
  filters: PlayerSearchFilters;
  metadata: PlayerFilterMetadata | null;
  name: string;
  onApply(filters: PlayerSearchFilters): void;
  onChangeName(name: string): void;
  onClose(): void;
  onReset(): void;
  onTeamSearch(name: string, leagueId?: string): void;
  teamOptions: FilterOption[];
  visible: boolean;
}

function FilterPresentation({ back, children, embedded, visible }: {
  back(): void;
  children: React.ReactNode;
  embedded: boolean;
  visible: boolean;
}) {
  if (!visible) return null;
  if (embedded) return <KeyboardAvoidingView behavior="padding" style={styles.embeddedRoot}>{children}</KeyboardAvoidingView>;
  return (
    <Modal animationType="slide" onRequestClose={back} presentationStyle="fullScreen" visible>
      <SafeAreaView style={styles.screen}>
        <KeyboardAvoidingView behavior="padding" style={styles.embeddedRoot}>{children}</KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}

function optionName(option: FilterOption | undefined) {
  if (!option) return undefined;
  return option.name?.trim() || `ID ${option.id}`;
}

function compactOptions(options: FilterOption[] | undefined) {
  return options ?? [];
}

function FilterTile({ label, onPress, selectedCount }: {
  label: string;
  onPress(): void;
  selectedCount: number;
}) {
  const selected = selectedCount > 0;
  return (
    <Pressable
      accessibilityHint={`${label} 선택 화면을 엽니다`}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [styles.filterTile, selected && styles.activeField, pressed && styles.pressed]}
    >
      <Text style={[styles.filterTileLabel, selected && styles.activeFieldText]}>{label}</Text>
      {selected ? <View style={styles.selectedCount}><Text style={styles.selectedCountText}>{selectedCount}</Text></View> : null}
      <Text style={[styles.filterTileArrow, selected && styles.activeFieldText]}>›</Text>
    </Pressable>
  );
}

function OptionCard({ layout, onPress, option, selected, textOnly = false }: {
  layout: OptionLayout;
  onPress(): void;
  option: FilterOption;
  selected: boolean;
  textOnly?: boolean;
}) {
  const visual = Boolean(option.imageUrl);
  const isCompact = layout === 'compactGrid';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.optionBase,
        layout === 'classGrid' && styles.classOption,
        layout === 'visualGrid' && styles.visualOption,
        layout === 'compactGrid' && styles.compactOption,
        layout === 'wideGrid' && styles.wideOption,
        layout === 'list' && styles.listOption,
        selected && styles.optionSelected,
        pressed && styles.pressed,
      ]}
    >
      {visual ? (
        <Image
          cachePolicy="memory-disk"
          contentFit="contain"
          source={{ uri: resolveApiResourceUrl(option.imageUrl) }}
          style={[
            styles.optionImage,
            layout === 'classGrid' && styles.classOptionImage,
            layout === 'list' && styles.listOptionImage,
          ]}
        />
      ) : isCompact || textOnly ? null : (
        <View style={[styles.monogram, layout === 'list' && styles.listMonogram, selected && styles.monogramSelected]}>
          <Text numberOfLines={1} style={[styles.monogramText, selected && styles.accentText]}>{option.id}</Text>
        </View>
      )}
      <Text
        numberOfLines={layout === 'classGrid' || layout === 'visualGrid' ? 2 : 1}
        style={[
          styles.optionText,
          (layout === 'classGrid' || layout === 'visualGrid') && styles.centeredOptionText,
          isCompact && styles.compactOptionText,
          selected && styles.optionTextSelected,
        ]}
      >
        {optionName(option)}
      </Text>
      {selected ? <View style={styles.checkBadge}><Text style={styles.checkText}>✓</Text></View> : null}
    </Pressable>
  );
}

function RangeRow({ label, maxValue, minValue, onChangeMax, onChangeMin, unit }: {
  label: string;
  maxValue?: string;
  minValue?: string;
  onChangeMax(value: string): void;
  onChangeMin(value: string): void;
  unit?: string;
}) {
  const minSelected = Boolean(minValue?.trim());
  const maxSelected = Boolean(maxValue?.trim());
  const selected = minSelected || maxSelected;
  return (
    <View style={[styles.rangeRow, selected && styles.activeRangeRow]}>
      <View style={styles.rangeLabelWrap}>
        <Text style={[styles.rangeLabel, selected && styles.activeRangeText]}>{label}</Text>
        {unit ? <Text style={[styles.rangeUnit, selected && styles.activeRangeText]}>{unit}</Text> : null}
      </View>
      <TextInput
        accessibilityLabel={`${label} 최솟값`}
        keyboardType="number-pad"
        onChangeText={(value) => onChangeMin(value.replace(/\D/g, ''))}
        placeholder="최소"
        placeholderTextColor={FILTER_HINT_TEXT}
        style={[styles.rangeInput, minSelected && styles.activeField, minSelected && styles.activeFieldText]}
        value={minValue ?? ''}
      />
      <Text style={[styles.rangeDash, selected && styles.activeRangeText]}>~</Text>
      <TextInput
        accessibilityLabel={`${label} 최댓값`}
        keyboardType="number-pad"
        onChangeText={(value) => onChangeMax(value.replace(/\D/g, ''))}
        placeholder="최대"
        placeholderTextColor={FILTER_HINT_TEXT}
        style={[styles.rangeInput, maxSelected && styles.activeField, maxSelected && styles.activeFieldText]}
        value={maxValue ?? ''}
      />
    </View>
  );
}

export function PlayerFilterModal({ embedded = false, filters, metadata, name, onApply, onChangeName, onClose, onReset, onTeamSearch, teamOptions, visible }: Props) {
  const [draft, setDraft] = useState<PlayerSearchFilters>(filters);
  const [selector, setSelector] = useState<SelectorDefinition | null>(null);
  const [selectorQuery, setSelectorQuery] = useState('');
  const [evolutionOpen, setEvolutionOpen] = useState(false);
  const [footOpen, setFootOpen] = useState(false);
  const [abilityOpen, setAbilityOpen] = useState(false);

  const set = <K extends keyof PlayerSearchFilters>(key: K, value: PlayerSearchFilters[K]) => {
    setDraft((current) => ({ ...current, [key]: value }));
  };

  const optionsFor = (key: SelectorKey): FilterOption[] => {
    switch (key) {
      case 'position': return POSITIONS;
      case 'classId': return compactOptions(metadata?.classes);
      case 'leagueId': return compactOptions(metadata?.leagues);
      case 'teamId': return teamOptions;
      case 'nationId': return compactOptions(metadata?.nations);
      case 'traitId': return compactOptions(metadata?.traits);
      case 'playStyleId': return compactOptions(metadata?.playStyles);
      case 'skillMoveName': return compactOptions(metadata?.skillMoves);
      case 'bodyType': return metadata?.bodyTypes?.length ? metadata.bodyTypes : BODY_TYPE_OPTIONS;
      case 'skillBoostId': return compactOptions(metadata?.skillBoosts);
      case 'priceLevel': return PRICE_LEVELS;
    }
  };

  const selectedOptionFor = (key: SelectorKey) => (
    optionsFor(key).find((option) => option.id === (Array.isArray(draft[key]) ? undefined : draft[key]))
  );

  const selectedValuesFor = (key: SelectorKey) => {
    const value = draft[key];
    return Array.isArray(value) ? value : [];
  };

  const toggleSelectorValue = (key: SelectorKey, id: string) => {
    const values = selectedValuesFor(key);
    set(key, (values.includes(id) ? values.filter((value) => value !== id) : [...values, id]) as PlayerSearchFilters[typeof key]);
  };

  const togglePositionGroup = (positions: readonly string[]) => {
    const selectedPositions = draft.position ?? [];
    const allSelected = positions.every((position) => selectedPositions.includes(position));
    set('position', allSelected
      ? selectedPositions.filter((position) => !positions.includes(position))
      : Array.from(new Set([...selectedPositions, ...positions])));
  };

  const selectedLeagueForTeamSearch = draft.leagueId?.length === 1 ? draft.leagueId[0] : undefined;

  const openSelector = (definition: SelectorDefinition) => {
    setEvolutionOpen(false);
    setFootOpen(false);
    setAbilityOpen(false);
    setSelectorQuery('');
    setSelector(definition);
    if (definition.key === 'teamId' && teamOptions.length === 0) onTeamSearch('', selectedLeagueForTeamSearch);
  };

  const selectorOptions = useMemo(() => {
    if (!selector) return [];
    const options = optionsFor(selector.key);
    if (selector.key === 'teamId') return options;
    const query = selectorQuery.trim().toLocaleLowerCase('ko-KR');
    if (!query) return options;
    return options.filter((option) => optionName(option)?.toLocaleLowerCase('ko-KR').includes(query));
    // The selected metadata group determines the available options.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [metadata, selector, selectorQuery, teamOptions]);

  const activeFilterCount = Object.entries(draft).reduce((count, [key, value]) => {
    if (key === 'sort') return count;
    if (Array.isArray(value)) return count + value.length;
    return count + (value === undefined || value === '' ? 0 : 1);
  }, 0);

  const back = () => {
    if (selector) {
      setSelector(null);
      setSelectorQuery('');
      return;
    }
    if (evolutionOpen) {
      setEvolutionOpen(false);
      return;
    }
    if (footOpen) {
      setFootOpen(false);
      return;
    }
    if (abilityOpen) {
      setAbilityOpen(false);
      return;
    }
    onClose();
  };

  const selectedValues = selector ? selectedValuesFor(selector.key) : [];
  const isTeamSelector = selector?.key === 'teamId';
  const selectedFoot = FOOT_OPTIONS.find((option) => option.id === draft.foot)?.name;
  const selectedWeakFoot = WEAK_FOOT_OPTIONS.find((option) => option.id === draft.weakFoot)?.name;
  const footSummary = [selectedFoot, selectedWeakFoot && `약발 ${selectedWeakFoot}`].filter(Boolean).join(' · ');
  const workRateSummary = draft.workRate?.length ? `활동량 ${draft.workRate.length}` : undefined;
  const staminaSummary = draft.staminaGrade?.length ? `체력 ${draft.staminaGrade.length}` : undefined;
  const skillMoveSummary = draft.skillMovesGrade?.length ? `개인기 ${draft.skillMovesGrade.length}` : undefined;
  const abilitySummary = [workRateSummary, staminaSummary, skillMoveSummary]
    .filter(Boolean)
    .join(' · ');

  return (
    <FilterPresentation back={back} embedded={embedded} visible={visible}>
        {(!embedded || selector) ? <View style={styles.header}>
          <Pressable accessibilityRole="button" onPress={back} style={styles.headerSideButton}>
            <Text style={styles.backIcon}>‹</Text>
          </Pressable>
          <View style={styles.headerTitleBlock}>
            <Text style={styles.headerTitle}>{selector ? `${selector.label} 선택` : '선수 필터'}</Text>
          </View>
          <View style={styles.headerSideButton} />
        </View> : null}

        {selector ? (
          <>
            {selector.searchable ? (
              <View style={styles.searchWrap}>
                <View style={styles.searchField}>
                  <Text style={styles.searchGlyph}>⌕</Text>
                  <TextInput
                    autoCapitalize="none"
                    autoCorrect={false}
                    onChangeText={setSelectorQuery}
                    onSubmitEditing={() => {
                      if (isTeamSelector) onTeamSearch(selectorQuery.trim(), selectedLeagueForTeamSearch);
                      Keyboard.dismiss();
                    }}
                    placeholder={selector.placeholder}
                    placeholderTextColor={FILTER_HINT_TEXT}
                    returnKeyType="search"
                    style={styles.searchInput}
                    value={selectorQuery}
                  />
                  {selectorQuery ? (
                    <Pressable onPress={() => setSelectorQuery('')} style={styles.searchClearButton}>
                      <Text style={styles.searchClearText}>×</Text>
                    </Pressable>
                  ) : null}
                </View>
                {isTeamSelector ? (
                  <Pressable
                    onPress={() => {
                      Keyboard.dismiss();
                      onTeamSearch(selectorQuery.trim(), selectedLeagueForTeamSearch);
                    }}
                    style={styles.teamSearchButton}
                  >
                    <Text style={styles.teamSearchText}>검색</Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}

            <View style={styles.selectorMeta}>
              <Text style={styles.selectorMetaText}>{selectedValues.length ? `${selectedValues.length}개 선택` : '전체'}</Text>
              <Text style={styles.selectorMetaHint}>
                {selectorOptions.length}개
              </Text>
            </View>

            <ScrollView contentContainerStyle={styles.optionGrid} keyboardShouldPersistTaps="handled">
              {selector.key === 'position' ? (
                <View style={styles.positionGroups}>
                  {POSITION_GROUPS.map((group) => {
                    const selectedCount = group.positions.filter((position) => selectedValues.includes(position)).length;
                    const allSelected = selectedCount === group.positions.length;
                    return (
                      <View key={group.label} style={styles.positionGroup}>
                        <Pressable
                          accessibilityLabel={`${group.label} 포지션 전체 ${allSelected ? '해제' : '선택'}`}
                          accessibilityRole="checkbox"
                          accessibilityState={{ checked: allSelected ? true : selectedCount ? 'mixed' : false }}
                          onPress={() => togglePositionGroup(group.positions)}
                          style={({ pressed }) => [styles.positionGroupToggle, pressed && styles.pressed]}
                        >
                          <View style={[styles.positionGroupCheck, selectedCount > 0 && styles.positionGroupCheckActive]}>
                            <Text style={styles.positionGroupCheckText}>{allSelected ? '✓' : selectedCount ? '−' : ''}</Text>
                          </View>
                          <Text style={styles.positionGroupLabel}>{group.label}</Text>
                        </Pressable>
                        <View style={styles.positionButtons}>
                          {group.positions.map((position) => {
                            const selected = selectedValues.includes(position);
                            return (
                              <Pressable
                                accessibilityRole="button"
                                accessibilityState={{ selected }}
                                key={position}
                                onPress={() => toggleSelectorValue('position', position)}
                                style={[styles.positionButton, selected && styles.positionButtonSelected]}
                              >
                                <Text style={[styles.positionButtonText, selected && styles.positionButtonTextSelected]}>{position}</Text>
                              </Pressable>
                            );
                          })}
                        </View>
                      </View>
                    );
                  })}
                </View>
              ) : selectorOptions.length ? selectorOptions.map((option) => (
                <OptionCard
                  key={option.id}
                  layout={selector.layout}
                  onPress={() => toggleSelectorValue(selector.key, option.id)}
                  option={option}
                  selected={selectedValues.includes(option.id)}
                  textOnly={selector.key === 'skillMoveName'}
                />
              )) : (
                <View style={styles.emptyOptions}>
                  <Text style={styles.emptyTitle}>{isTeamSelector ? '클럽을 검색해 주세요' : '일치하는 항목이 없습니다'}</Text>
                  <Text style={styles.emptyText}>{isTeamSelector ? '클럽 이름을 입력한 뒤 검색하세요.' : '검색어를 바꿔보세요.'}</Text>
                </View>
              )}
            </ScrollView>

            <View style={styles.footer}>
              <Pressable onPress={() => set(selector.key, [] as PlayerSearchFilters[typeof selector.key])} style={styles.secondaryButton}>
                <Text style={styles.secondaryButtonText}>전체</Text>
              </Pressable>
              <Pressable onPress={back} style={styles.primaryButton}>
                <Text style={styles.primaryButtonText}>선택 완료</Text>
              </Pressable>
            </View>
          </>
        ) : (
          <>
            <ScrollView contentContainerStyle={styles.mainContent} keyboardShouldPersistTaps="handled">
              <View style={[styles.playerNameField, Boolean(name.trim()) && styles.activeField]}>
                <Text style={[styles.playerNameGlyph, Boolean(name.trim()) && styles.activeFieldText]}>⌕</Text>
                <TextInput
                  accessibilityLabel="선수 이름 검색"
                  autoCapitalize="none"
                  autoCorrect={false}
                  onChangeText={onChangeName}
                  placeholder="선수명 검색 (다중 검색 가능)"
                  placeholderTextColor={FILTER_HINT_TEXT}
                  returnKeyType="done"
                  style={[styles.playerNameInput, Boolean(name.trim()) && styles.activeFieldText]}
                  value={name}
                />
                {name ? (
                  <Pressable onPress={() => onChangeName('')} style={styles.searchClearButton}>
                    <Text style={[styles.searchClearText, Boolean(name.trim()) && styles.activeFieldText]}>×</Text>
                  </Pressable>
                ) : null}
              </View>

              <View style={styles.mainIntroRow}>
                <Text style={styles.mainTitle}>선수 조건</Text>
              </View>

              <View style={styles.filterGrid}>
                {SELECTORS.map((definition) => (
                  <FilterTile
                    key={definition.key}
                    label={definition.label}
                    onPress={() => openSelector(definition)}
                    selectedCount={selectedValuesFor(definition.key).length}
                  />
                ))}
              </View>

              <View style={[styles.inlineDropdownRow, (footOpen || evolutionOpen) && styles.inlineDropdownRowOpen]}>
                <View style={styles.inlineDropdownCell}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ expanded: footOpen, selected: Boolean(footSummary) }}
                    onPress={() => {
                      setEvolutionOpen(false);
                      setAbilityOpen(false);
                      setFootOpen((current) => !current);
                    }}
                    style={[styles.inlineTrigger, Boolean(footSummary) && styles.activeField]}
                  >
                    <View>
                      <Text style={[styles.inlineLabel, Boolean(footSummary) && styles.activeFieldText]}>주발/약발</Text>
                      <Text numberOfLines={1} style={[styles.inlineValue, Boolean(footSummary) && styles.activeFieldText]}>
                        {footSummary || '전체'}
                      </Text>
                    </View>
                    <Text style={[styles.inlineChevron, Boolean(footSummary) && styles.activeFieldText]}>{footOpen ? '⌃' : '⌄'}</Text>
                  </Pressable>
                  {footOpen ? (
                    <View style={styles.footMenu}>
                      <View style={styles.footSection}>
                        <Text style={styles.footSectionLabel}>주발</Text>
                        <View style={styles.footOptionRow}>
                          {FOOT_OPTIONS.map((option) => {
                            const selected = draft.foot === option.id;
                            return (
                              <Pressable
                                key={option.id}
                                onPress={() => {
                                  set('foot', selected ? undefined : option.id);
                                  if (option.id === 'both' && !selected) set('weakFoot', '5');
                                }}
                                style={[styles.footOption, selected && styles.footOptionSelected]}
                              >
                                <Text style={[styles.footOptionText, selected && styles.footOptionTextSelected]}>{option.name}</Text>
                              </Pressable>
                            );
                          })}
                        </View>
                      </View>
                      <View style={styles.footSectionDivider} />
                      <View style={styles.footSection}>
                        <Text style={styles.footSectionLabel}>약발</Text>
                        <View style={styles.footOptionRow}>
                          {WEAK_FOOT_OPTIONS.map((option) => {
                            const selected = draft.weakFoot === option.id;
                            return (
                              <Pressable
                                key={option.id}
                                onPress={() => {
                                  set('weakFoot', selected ? undefined : option.id);
                                  if (draft.foot === 'both' && (selected || option.id !== '5')) set('foot', undefined);
                                }}
                                style={[styles.footOption, selected && styles.footOptionSelected]}
                              >
                                <Text style={[styles.footOptionText, selected && styles.footOptionTextSelected]}>{option.name}</Text>
                              </Pressable>
                            );
                          })}
                        </View>
                      </View>
                      <Pressable
                        onPress={() => {
                          set('foot', undefined);
                          set('weakFoot', undefined);
                        }}
                        style={styles.footClearButton}
                      >
                        <Text style={styles.footClearText}>주발/약발 전체 해제</Text>
                      </Pressable>
                    </View>
                  ) : null}
                </View>

                <View style={styles.inlineDropdownCell}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ expanded: evolutionOpen, selected: Boolean(draft.priceLevel) }}
                    onPress={() => {
                      setFootOpen(false);
                      setAbilityOpen(false);
                      setEvolutionOpen((current) => !current);
                    }}
                    style={[styles.inlineTrigger, Boolean(draft.priceLevel) && styles.activeField]}
                  >
                    <View>
                      <Text style={[styles.inlineLabel, Boolean(draft.priceLevel) && styles.activeFieldText]}>진화 등급</Text>
                      <Text style={[styles.inlineValue, Boolean(draft.priceLevel) && styles.activeFieldText]}>
                        {optionName(selectedOptionFor('priceLevel')) ?? '전체'}
                      </Text>
                    </View>
                    <View style={styles.evolutionTriggerEnd}>
                      {selectedOptionFor('priceLevel')?.imageUrl ? (
                        <Image
                          cachePolicy="memory-disk"
                          contentFit="contain"
                          source={{ uri: resolveApiResourceUrl(selectedOptionFor('priceLevel')?.imageUrl) }}
                          style={styles.evolutionCurrentImage}
                        />
                      ) : null}
                      <Text style={[styles.inlineChevron, Boolean(draft.priceLevel) && styles.activeFieldText]}>{evolutionOpen ? '⌃' : '⌄'}</Text>
                    </View>
                  </Pressable>
                  {evolutionOpen ? (
                    <ScrollView
                      contentContainerStyle={styles.evolutionMenuContent}
                      nestedScrollEnabled
                      showsVerticalScrollIndicator
                      style={styles.smallEvolutionMenu}
                    >
                      <Pressable
                        onPress={() => {
                          set('priceLevel', undefined);
                          setEvolutionOpen(false);
                        }}
                        style={[styles.evolutionOption, !draft.priceLevel && styles.inlineOptionSelected]}
                      >
                        <View style={styles.evolutionPlaceholderIcon} />
                        <Text style={[styles.evolutionOptionText, !draft.priceLevel && styles.inlineOptionTextSelected]}>전체</Text>
                      </Pressable>
                      {PRICE_LEVELS.map((option) => {
                        const selected = draft.priceLevel === option.id;
                        return (
                          <Pressable
                            key={option.id}
                            onPress={() => {
                              set('priceLevel', selected ? undefined : option.id);
                              setEvolutionOpen(false);
                            }}
                            style={[styles.evolutionOption, selected && styles.inlineOptionSelected]}
                          >
                            <Image
                              cachePolicy="memory-disk"
                              contentFit="contain"
                              source={{ uri: resolveApiResourceUrl(option.imageUrl) }}
                              style={styles.evolutionOptionImage}
                            />
                            <Text style={[styles.evolutionOptionText, selected && styles.inlineOptionTextSelected]}>{option.name}</Text>
                          </Pressable>
                        );
                      })}
                    </ScrollView>
                  ) : null}
                </View>
              </View>

              <View style={styles.abilityDropdown}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ expanded: abilityOpen, selected: Boolean(abilitySummary) }}
                  onPress={() => {
                    setFootOpen(false);
                    setEvolutionOpen(false);
                    setAbilityOpen((current) => !current);
                  }}
                  style={[styles.abilityTrigger, Boolean(abilitySummary) && styles.activeField]}
                >
                  <View style={styles.abilityTriggerText}>
                    <Text style={[styles.inlineLabel, Boolean(abilitySummary) && styles.activeFieldText]}>활동량 · 체력 · 개인기</Text>
                    <Text numberOfLines={1} style={[styles.inlineValue, Boolean(abilitySummary) && styles.activeFieldText]}>
                      {abilitySummary || '전체'}
                    </Text>
                  </View>
                  <Text style={[styles.inlineChevron, Boolean(abilitySummary) && styles.activeFieldText]}>{abilityOpen ? '⌃' : '⌄'}</Text>
                </Pressable>
                {abilityOpen ? (
                  <View style={styles.abilityMenu}>
                    <View style={styles.abilitySection}>
                      <View style={styles.abilityLabelBlock}>
                        <Text style={styles.abilityLabel}>활동량</Text>
                        <Text style={styles.abilityHint}>공격/수비</Text>
                      </View>
                      <View style={styles.workRateGrid}>
                        {WORK_RATE_OPTIONS.map((option) => {
                          const selected = draft.workRate?.includes(option.id) ?? false;
                          return (
                            <Pressable
                              key={option.id}
                              onPress={() => set(
                                'workRate',
                                selected
                                  ? draft.workRate?.filter((value) => value !== option.id)
                                  : [...(draft.workRate ?? []), option.id],
                              )}
                              style={[styles.abilityOption, styles.workRateOption, selected && styles.abilityOptionSelected]}
                            >
                              <Text style={[styles.abilityOptionText, selected && styles.abilityOptionTextSelected]}>{option.name}</Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    </View>
                    <View style={styles.abilityDivider} />
                    <View style={styles.abilitySection}>
                      <View style={styles.abilityLabelBlock}>
                        <Text style={styles.abilityLabel}>체력</Text>
                        <Text style={styles.abilityHint}>등급 선택</Text>
                      </View>
                      <View style={styles.abilityOptionRow}>
                        {STAMINA_OPTIONS.map((option) => {
                          const selected = draft.staminaGrade?.includes(option.id) ?? false;
                          return (
                            <Pressable
                              key={option.id}
                              onPress={() => set(
                                'staminaGrade',
                                selected
                                  ? draft.staminaGrade?.filter((value) => value !== option.id)
                                  : [...(draft.staminaGrade ?? []), option.id],
                              )}
                              style={[styles.abilityOption, selected && styles.abilityOptionSelected]}
                            >
                              <Text style={[styles.abilityOptionText, selected && styles.abilityOptionTextSelected]}>{option.name}</Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    </View>
                    <View style={styles.abilityDivider} />
                    <View style={styles.abilitySection}>
                      <View style={styles.abilityLabelBlock}>
                        <Text style={styles.abilityLabel}>개인기</Text>
                        <Text style={styles.abilityHint}>등급 선택</Text>
                      </View>
                      <View style={styles.abilityOptionRow}>
                        {SKILL_MOVE_OPTIONS.map((option) => {
                          const selected = draft.skillMovesGrade?.includes(option.id) ?? false;
                          return (
                            <Pressable
                              key={option.id}
                              onPress={() => set(
                                'skillMovesGrade',
                                selected
                                  ? draft.skillMovesGrade?.filter((value) => value !== option.id)
                                  : [...(draft.skillMovesGrade ?? []), option.id],
                              )}
                              style={[styles.abilityOption, selected && styles.abilityOptionSelected]}
                            >
                              <Text style={[styles.abilityOptionText, selected && styles.abilityOptionTextSelected]}>{option.name}</Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    </View>
                  </View>
                ) : null}
              </View>

              <View style={styles.rangePanel}>
                <RangeRow
                  label="기본 OVR"
                  maxValue={draft.maxOvr}
                  minValue={draft.minOvr}
                  onChangeMax={(value) => set('maxOvr', value)}
                  onChangeMin={(value) => set('minOvr', value)}
                />
                <View style={styles.divider} />
                <RangeRow
                  label="키"
                  maxValue={draft.maxHeight}
                  minValue={draft.minHeight}
                  onChangeMax={(value) => set('maxHeight', value)}
                  onChangeMin={(value) => set('minHeight', value)}
                  unit="cm"
                />
                <View style={styles.divider} />
                <RangeRow
                  label="몸무게"
                  maxValue={draft.maxWeight}
                  minValue={draft.minWeight}
                  onChangeMax={(value) => set('maxWeight', value)}
                  onChangeMin={(value) => set('minWeight', value)}
                  unit="kg"
                />
                <View style={styles.divider} />
                <RangeRow
                  label="선수가치"
                  maxValue={draft.maxPrice}
                  minValue={draft.minPrice}
                  onChangeMax={(value) => set('maxPrice', value)}
                  onChangeMin={(value) => set('minPrice', value)}
                  unit="MP"
                />
              </View>
            </ScrollView>

            <View style={styles.footer}>
              <Pressable
                onPress={() => {
                  setDraft({ sort: 'ovrDesc' });
                  onReset();
                }}
                style={styles.secondaryButton}
              >
                <Text style={styles.secondaryButtonText}>초기화</Text>
              </Pressable>
              <Pressable onPress={() => onApply(draft)} style={styles.primaryButton}>
                <Text style={styles.primaryButtonText}>선수 검색{activeFilterCount ? ` · ${activeFilterCount}` : ''}</Text>
              </Pressable>
            </View>
          </>
        )}
    </FilterPresentation>
  );
}

const styles = StyleSheet.create({
  embeddedRoot: { backgroundColor: '#15171B', flex: 1 },
  screen: { backgroundColor: '#15171B', flex: 1 },
  pressed: { opacity: 0.7 },
  accentText: { color: SELECTED_MARK },
  header: {
    alignItems: 'center',
    backgroundColor: '#22262C',
    borderBottomColor: '#373D46',
    borderBottomWidth: 1,
    flexDirection: 'row',
    minHeight: 52,
    paddingHorizontal: spacing.sm,
  },
  headerSideButton: { alignItems: 'center', justifyContent: 'center', minHeight: 44, minWidth: 52 },
  backIcon: { color: FILTER_TEXT, fontFamily: 'FCOAllSans-Regular', fontSize: 36, lineHeight: 38 },
  headerTitleBlock: { alignItems: 'center', flex: 1 },
  headerTitle: { color: FILTER_TEXT, fontFamily: 'FCOAllSans-Bold', fontSize: 18, letterSpacing: -0.4 },
  mainContent: { backgroundColor: '#15171B', gap: spacing.md, padding: spacing.md, paddingBottom: spacing.xl },
  playerNameField: { alignItems: 'center', backgroundColor: '#101523', borderColor: colors.accent, borderWidth: 1, flexDirection: 'row', minHeight: 50 },
  playerNameGlyph: { color: colors.accent, fontFamily: 'FCOAllSans-Regular', fontSize: 22, marginLeft: 12 },
  playerNameInput: { color: '#FFFFFF', flex: 1, fontFamily: 'FCOAllSans-Regular', fontSize: 14, minHeight: 48, paddingHorizontal: 10 },
  mainIntroRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', zIndex: 40 },
  mainTitle: { color: FILTER_TEXT, fontFamily: 'FCOAllSans-Bold', fontSize: 17 },
  mainDescription: { color: FILTER_HINT_TEXT, fontFamily: 'FCOAllSans-Regular', fontSize: 13, marginTop: 3 },
  filterGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  filterTile: {
    alignItems: 'center',
    backgroundColor: '#151A2B',
    borderColor: '#252C43',
    borderWidth: 1,
    flexDirection: 'row',
    gap: 6,
    minHeight: 46,
    paddingHorizontal: 11,
    paddingVertical: 8,
  },
  activeField: { backgroundColor: SELECTED_BACKGROUND, borderColor: SELECTED_BORDER },
  activeFieldText: { color: SELECTED_TEXT },
  filterTileLabel: { color: FILTER_TEXT, fontFamily: 'FCOAllSans-Bold', fontSize: 13 },
  selectedCount: { alignItems: 'center', backgroundColor: SELECTED_BADGE_BACKGROUND, height: 18, justifyContent: 'center', minWidth: 18, paddingHorizontal: 4 },
  selectedCountText: { color: SELECTED_MARK, fontFamily: 'FCOAllSans-Bold', fontSize: 12 },
  filterTileArrow: { color: FILTER_HINT_TEXT, fontFamily: 'FCOAllSans-Regular', fontSize: 17, lineHeight: 21 },
  inlineDropdownRow: { flexDirection: 'row', gap: 8, zIndex: 20 },
  inlineDropdownRowOpen: { zIndex: 30 },
  inlineDropdownCell: { flex: 1, position: 'relative' },
  inlineTrigger: { alignItems: 'center', backgroundColor: '#22262C', borderColor: '#373D46', borderWidth: 1, flexDirection: 'row', justifyContent: 'space-between', minHeight: 52, paddingHorizontal: 11 },
  inlineLabel: { color: FILTER_TEXT, fontFamily: 'FCOAllSans-Regular', fontSize: 13 },
  inlineValue: { color: FILTER_HINT_TEXT, fontFamily: 'FCOAllSans-Bold', fontSize: 13, marginTop: 2, maxWidth: 116 },
  inlineChevron: { color: '#62E58B', fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
  footMenu: { backgroundColor: '#1A2031', borderColor: '#373D46', borderWidth: 1, elevation: 20, left: 0, padding: 8, position: 'absolute', top: 56, width: 260, zIndex: 40 },
  footSection: { gap: 6 },
  footSectionLabel: { color: FILTER_TEXT, fontFamily: 'FCOAllSans-Bold', fontSize: 13 },
  footOptionRow: { flexDirection: 'row', gap: 4 },
  footOption: { alignItems: 'center', backgroundColor: '#29293B', borderColor: '#34344A', borderWidth: 1, flex: 1, justifyContent: 'center', minHeight: 36, paddingHorizontal: 5 },
  footOptionSelected: { backgroundColor: SELECTED_BACKGROUND, borderColor: SELECTED_BORDER },
  footOptionText: { color: FILTER_TEXT, fontFamily: 'FCOAllSans-Bold', fontSize: 13 },
  footOptionTextSelected: { color: SELECTED_TEXT },
  footSectionDivider: { backgroundColor: '#373D46', height: 1, marginVertical: 8 },
  footClearButton: { alignItems: 'center', borderColor: '#373D46', borderTopWidth: 1, justifyContent: 'center', marginTop: 8, minHeight: 34 },
  footClearText: { color: FILTER_HINT_TEXT, fontFamily: 'FCOAllSans-Regular', fontSize: 13 },
  inlineOption: { justifyContent: 'center', minHeight: 39, paddingHorizontal: 10 },
  inlineOptionSelected: { backgroundColor: SELECTED_BACKGROUND },
  inlineOptionText: { color: FILTER_TEXT, fontFamily: 'FCOAllSans-Bold', fontSize: 13 },
  inlineOptionTextSelected: { color: SELECTED_TEXT },
  evolutionTriggerEnd: { alignItems: 'center', flexDirection: 'row', gap: 3 },
  evolutionCurrentImage: { height: 30, width: 34 },
  smallEvolutionMenu: { backgroundColor: '#1A2031', borderColor: '#373D46', borderWidth: 1, elevation: 20, left: 0, maxHeight: 158, position: 'absolute', right: 0, top: 56, zIndex: 40 },
  evolutionMenuContent: { paddingVertical: 3 },
  evolutionOption: { alignItems: 'center', flexDirection: 'row', minHeight: 46, paddingHorizontal: 8 },
  evolutionPlaceholderIcon: { height: 34, marginRight: 5, width: 38 },
  evolutionOptionImage: { height: 34, marginRight: 5, width: 38 },
  evolutionOptionText: { color: FILTER_TEXT, flex: 1, fontFamily: 'FCOAllSans-Bold', fontSize: 13 },
  abilityDropdown: { position: 'relative' },
  abilityTrigger: {
    alignItems: 'center',
    backgroundColor: '#22262C',
    borderColor: '#373D46',
    borderWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    minHeight: 52,
    paddingHorizontal: 11,
  },
  abilityTriggerText: { flex: 1, paddingRight: 8 },
  abilityMenu: { backgroundColor: '#1A2031', borderColor: '#373D46', borderTopWidth: 0, borderWidth: 1, padding: 9 },
  abilitySection: { alignItems: 'flex-start', flexDirection: 'row', gap: 7 },
  abilityLabelBlock: { flexShrink: 0, paddingTop: 7, width: 58 },
  abilityLabel: { color: FILTER_TEXT, fontFamily: 'FCOAllSans-Bold', fontSize: 13 },
  abilityHint: { color: FILTER_HINT_TEXT, fontFamily: 'FCOAllSans-Regular', fontSize: 12, marginTop: 2 },
  abilityOptionRow: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  workRateGrid: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  abilityOption: {
    alignItems: 'center',
    backgroundColor: '#29293B',
    borderColor: '#34344A',
    borderWidth: 1,
    flexGrow: 1,
    justifyContent: 'center',
    minHeight: 36,
    minWidth: 48,
    paddingHorizontal: 5,
  },
  workRateOption: { flexBasis: '30%' },
  abilityOptionSelected: { backgroundColor: SELECTED_BACKGROUND, borderColor: SELECTED_BORDER },
  abilityOptionText: { color: FILTER_TEXT, fontFamily: 'FCOAllSans-Bold', fontSize: 13 },
  abilityOptionTextSelected: { color: SELECTED_TEXT },
  abilityDivider: { backgroundColor: '#373D46', height: 1, marginVertical: 8 },
  rangePanel: { backgroundColor: '#22262C', borderColor: '#373D46', borderWidth: 1 },
  rangeRow: { alignItems: 'center', flexDirection: 'row', gap: 6, minHeight: 62, overflow: 'hidden', paddingHorizontal: 10 },
  activeRangeRow: { backgroundColor: 'rgba(98, 229, 139, 0.06)' },
  activeRangeText: { color: SELECTED_TEXT },
  rangeLabelWrap: { flexShrink: 0, width: 68 },
  rangeLabel: { color: FILTER_TEXT, fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
  rangeUnit: { color: '#62E58B', fontFamily: 'FCOAllSans-Bold', fontSize: 12, marginTop: 2 },
  rangeInput: {
    backgroundColor: '#1B2032',
    borderColor: '#2A3147',
    borderWidth: 1,
    color: '#FFFFFF',
    flex: 1,
    flexBasis: 0,
    fontSize: 13,
    fontFamily: 'FCOAllSans-Bold',
    minHeight: 42,
    minWidth: 0,
    paddingHorizontal: 6,
    textAlign: 'center',
  },
  rangeDash: { color: FILTER_HINT_TEXT, fontFamily: 'FCOAllSans-Bold', fontSize: 13 },
  divider: { backgroundColor: '#373D46', height: 1, marginLeft: 12 },
  searchWrap: { flexDirection: 'row', gap: 7, paddingHorizontal: spacing.md, paddingTop: 12 },
  searchField: {
    alignItems: 'center',
    backgroundColor: '#151A2B',
    borderColor: '#2A3147',
    borderWidth: 1,
    flex: 1,
    flexDirection: 'row',
    minHeight: 46,
  },
  searchGlyph: { color: colors.accent, fontSize: 21, marginLeft: 11, marginRight: 2 },
  searchInput: { color: '#FFFFFF', flex: 1, fontFamily: 'FCOAllSans-Regular', fontSize: 13, minHeight: 44, paddingHorizontal: 7 },
  searchClearButton: { alignItems: 'center', height: 44, justifyContent: 'center', width: 38 },
  searchClearText: { color: FILTER_HINT_TEXT, fontFamily: 'FCOAllSans-Regular', fontSize: 23 },
  teamSearchButton: { alignItems: 'center', backgroundColor: '#62E58B', justifyContent: 'center', paddingHorizontal: 14 },
  teamSearchText: { color: '#07120B', fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
  selectorMeta: { alignItems: 'center', backgroundColor: '#15171B', flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: spacing.md, paddingBottom: 8, paddingTop: 12 },
  selectorMetaText: { color: FILTER_TEXT, fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
  selectorMetaHint: { color: FILTER_HINT_TEXT, fontFamily: 'FCOAllSans-Regular', fontSize: 13 },
  optionGrid: { backgroundColor: '#15171B', flexDirection: 'row', flexGrow: 1, flexWrap: 'wrap', gap: 6, paddingHorizontal: spacing.md, paddingBottom: spacing.xl },
  positionGroups: { gap: 24, paddingVertical: 6, width: '100%' },
  positionGroup: { alignItems: 'flex-start', flexDirection: 'row', gap: 10 },
  positionGroupToggle: { alignItems: 'center', flexDirection: 'row', gap: 6, minHeight: 48, width: 82 },
  positionGroupCheck: { alignItems: 'center', borderColor: '#66707B', borderWidth: 1, height: 20, justifyContent: 'center', width: 20 },
  positionGroupCheckActive: { backgroundColor: SELECTED_BACKGROUND, borderColor: SELECTED_BORDER },
  positionGroupCheckText: { color: SELECTED_MARK, fontFamily: 'FCOAllSans-Bold', fontSize: 14, lineHeight: 16 },
  positionGroupLabel: { color: FILTER_TEXT, flexShrink: 1, fontFamily: 'FCOAllSans-Bold', fontSize: 13 },
  positionButtons: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  positionButton: { alignItems: 'center', backgroundColor: '#29293B', borderColor: '#34344A', borderWidth: 1, justifyContent: 'center', minHeight: 48, width: '31.8%' },
  positionButtonSelected: { backgroundColor: SELECTED_BACKGROUND, borderColor: SELECTED_BORDER },
  positionButtonText: { color: FILTER_TEXT, fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
  positionButtonTextSelected: { color: SELECTED_TEXT },
  optionBase: { backgroundColor: '#1C1C2E', borderColor: '#2A2A3D', borderWidth: 1, position: 'relative' },
  optionSelected: { backgroundColor: SELECTED_BACKGROUND, borderColor: SELECTED_BORDER },
  classOption: { alignItems: 'center', aspectRatio: 1, justifyContent: 'center', padding: 5, width: '23.6%' },
  visualOption: { alignItems: 'center', justifyContent: 'center', minHeight: 72, padding: 5, width: '23.6%' },
  compactOption: { alignItems: 'center', justifyContent: 'center', minHeight: 46, paddingHorizontal: 4, width: '18.7%' },
  wideOption: { alignItems: 'center', flexDirection: 'row', minHeight: 54, paddingHorizontal: 9, width: '49%' },
  listOption: { alignItems: 'center', flexDirection: 'row', minHeight: 60, paddingHorizontal: 12, width: '100%' },
  optionImage: { height: 32, marginBottom: 4, width: 32 },
  classOptionImage: { height: 44, width: 54 },
  listOptionImage: { height: 48, marginBottom: 0, marginRight: 12, width: 56 },
  monogram: { alignItems: 'center', backgroundColor: '#29293B', height: 32, justifyContent: 'center', marginRight: 8, width: 32 },
  listMonogram: { height: 38, width: 38 },
  monogramSelected: { backgroundColor: SELECTED_BADGE_BACKGROUND },
  monogramText: { color: FILTER_HINT_TEXT, fontFamily: 'FCOAllSans-Bold', fontSize: 12, maxWidth: 30 },
  optionText: { color: FILTER_TEXT, flex: 1, fontFamily: 'FCOAllSans-Regular', fontSize: 13, lineHeight: 18 },
  centeredOptionText: { flex: 0, textAlign: 'center' },
  compactOptionText: { color: FILTER_TEXT, flex: 0, fontSize: 14, textAlign: 'center' },
  optionTextSelected: { color: SELECTED_TEXT },
  checkBadge: { alignItems: 'center', backgroundColor: SELECTED_BADGE_BACKGROUND, borderColor: SELECTED_BORDER, borderWidth: 1, height: 16, justifyContent: 'center', position: 'absolute', right: 4, top: 4, width: 16 },
  checkText: { color: SELECTED_MARK, fontFamily: 'FCOAllSans-Bold', fontSize: 12 },
  emptyOptions: { alignItems: 'center', justifyContent: 'center', minHeight: 240, padding: spacing.xl, width: '100%' },
  emptyTitle: { color: FILTER_TEXT, fontFamily: 'FCOAllSans-Bold', fontSize: 16, textAlign: 'center' },
  emptyText: { color: FILTER_HINT_TEXT, fontFamily: 'FCOAllSans-Regular', fontSize: 14, marginTop: 6, textAlign: 'center' },
  footer: { backgroundColor: '#22262C', borderTopColor: '#373D46', borderTopWidth: 1, flexDirection: 'row', gap: 8, padding: 12 },
  secondaryButton: { alignItems: 'center', borderColor: '#62E58B', borderRadius: 999, borderWidth: 1, justifyContent: 'center', minHeight: 50, paddingHorizontal: 21 },
  secondaryButtonText: { color: FILTER_TEXT, fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
  primaryButton: { alignItems: 'center', backgroundColor: '#62E58B', borderRadius: 999, flex: 1, justifyContent: 'center', minHeight: 50 },
  primaryButtonText: { color: '#07120B', fontFamily: 'FCOAllSans-Bold', fontSize: 14 },
});
