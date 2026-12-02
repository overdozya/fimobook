import { type ExternalPathString, Link, Stack, useLocalSearchParams } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors, spacing } from '@/constants/theme';
import { apiBaseUrl } from '@/services/api';

type LegalDocument = 'community' | 'privacy' | 'terms';

interface LegalSection {
  heading: string;
  body: string;
  links?: { href: string; label: string }[];
}

const DOCUMENTS: Record<LegalDocument, { title: string; intro?: string; sections: LegalSection[] }> = {
  privacy: {
    title: '개인정보처리방침',
    sections: [
      {
        heading: '계정 정보',
        body: '로그인 공급자와 공급자 사용자 식별값, 표시 이름을 처리합니다. 소셜 로그인 공급자의 이메일, 전화번호, 주소, 생년월일과 넥슨 계정 정보는 저장하지 않습니다.',
      },
      {
        heading: '서비스 콘텐츠와 설정',
        body: '게시글·댓글·선수후기·투표·공감, 신고 사유와 설명, 차단·북마크·관심 선수와 저장 스쿼드를 처리합니다. 공개로 작성하거나 공개 설정한 내용은 다른 이용자에게 보이고 비공개 스쿼드는 본인만 볼 수 있습니다. 웹 문의·삭제 요청에는 사용자가 입력한 연락 이메일, 계정 식별 정보와 문의 내용을 처리하며, 오류·보안·접속 처리에 필요한 최소 서버 기록을 사용합니다.',
      },
      {
        heading: '이용 목적',
        body: '로그인 상태 유지, 사용자 작성 콘텐츠와 스쿼드 저장, 신고·차단 처리, 서비스 오류 확인과 부정 이용 방지에 사용합니다. 넥슨 또는 FC Mobile 계정과 연결하지 않습니다.',
      },
      {
        heading: '보관과 삭제',
        body: '계정 정보와 연결된 서비스 콘텐츠는 계정 삭제 전까지 보관합니다. 앱의 내 정보에서 삭제하면 운영 DB의 계정, 게시글·댓글·후기·반응·투표, 북마크·관심 선수와 저장 스쿼드가 함께 삭제됩니다. 도배 방지용 작성 시각·내용 요약 해시는 24시간이 지난 뒤 정기 삭제합니다. 웹 요청 정보는 처리 완료 30일 후 삭제하고, 장애 복구용 백업은 최대 7일 이내 순환 삭제하며 일반 서비스 처리에는 사용하지 않습니다. 법령상 보관 의무가 생기는 경우 해당 범위와 기간만 별도 보관합니다.',
        links: [{ href: `${apiBaseUrl}/account-deletion`, label: '앱을 사용할 수 없을 때 계정 삭제 요청' }],
      },
      {
        heading: '보호 조치',
        body: '통신 구간에 HTTPS를 사용하며 모바일 로그인 토큰은 기기의 안전한 저장소에 보관합니다. 서버의 갱신 토큰은 원문이 아닌 해시로 저장하고, 인증 비밀키는 앱에 포함하지 않습니다. 운영 서버와 데이터베이스는 AWS 서울 리전에서 처리하며 데이터베이스의 외부 접근을 제한합니다.',
      },
      {
        heading: '외부 로그인',
        body: 'Google 로그인을 선택하면 Google의 인증 화면과 개인정보처리방침이 함께 적용됩니다. 엪모북은 비밀번호를 전달받거나 저장하지 않습니다.',
        links: [{ href: 'https://policies.google.com/privacy?hl=ko', label: 'Google 개인정보처리방침' }],
      },
      {
        heading: '광고',
        body: '광고가 활성화된 경우 Google Mobile Ads SDK가 IP 주소와 이를 이용한 대략적 위치, 광고 ID·앱 세트 ID 등 기기 식별자, 기기·앱 정보, 앱 실행·광고 조회·클릭 등 상호작용 정보, 앱·광고 SDK의 성능·오류 등 진단 정보를 수집하여 Google에 전송합니다. 광고 제공·측정·분석, 빈도 제한과 부정 광고 방지에 사용하며 광고를 위해 정밀 위치 권한을 요청하지 않습니다. 실제 처리 항목은 기기 설정·동의 선택·SDK 설정에 따라 달라질 수 있습니다. Google이 처리하는 정보와 보관 방식에는 Google의 정책이 적용됩니다.',
        links: [{ href: 'https://policies.google.com/technologies/partner-sites?hl=ko', label: 'Google이 파트너 앱의 정보를 사용하는 방법' }],
      },
      {
        heading: '광고 개인정보 선택',
        body: '동의가 필요한 지역에서는 광고를 요청하기 전에 동의 화면을 제공합니다. 동의 설정 변경 기능이 필요한 경우 더보기 → 광고 개인정보 설정에서 다시 열 수 있습니다. 광고 ID는 Android 기기 설정에서 재설정하거나 삭제할 수 있습니다. 광고 동의가 없거나 광고를 불러오지 못해도 앱의 일반 기능은 이용할 수 있습니다.',
      },
      {
        heading: '문의',
        body: '엪모북은 개인정보를 판매하지 않습니다. 개인정보 열람·정정·삭제와 운영 문의는 아래 온라인 문의에서 접수할 수 있습니다. 처리 항목이나 보관 기준이 바뀌면 시행 전에 공개 방침과 앱을 통해 알립니다.',
        links: [
          { href: `${apiBaseUrl}/support`, label: '개인정보·운영 문의' },
          { href: `${apiBaseUrl}/privacy`, label: '공개 개인정보처리방침' },
        ],
      },
    ],
  },
  terms: {
    title: '이용약관',
    intro: '엪모북을 이용하기 전에 아래 내용을 확인해 주세요. 서비스를 이용하면 본 약관에 동의한 것으로 봅니다.',
    sections: [
      {
        heading: '제1조 목적',
        body: '본 약관은 엪모북이 제공하는 FC Mobile 선수 정보 검색·비교, 스쿼드 구성, 커뮤니티, 선수 후기, 쿠폰 및 편의 도구 등 서비스의 이용 조건과 이용자 및 운영자의 권리·의무를 정합니다.',
      },
      {
        heading: '제2조 서비스의 성격',
        body: '엪모북은 EA 또는 NEXON과 제휴하거나 공식적으로 연관된 서비스가 아닌 독립적인 정보·커뮤니티 서비스입니다. 표시된 선수 데이터와 이미지는 EA SPORTS FC MOBILE의 게임 내 정보를 기반으로 하며, 게임 관련 자료의 저작권·상표권 등 권리는 각 권리자에게 있습니다. 가격, 능력치, 일정과 기타 정보는 실제 게임과 다르거나 변경될 수 있습니다.',
      },
      {
        heading: '제3조 회원가입 및 계정',
        body: 'Google 인증으로 계정을 만들 수 있으며 엪모북은 NEXON 계정 정보나 Google 비밀번호를 요구하지 않습니다. 이용자는 정확한 정보를 제공하고 자신의 계정을 안전하게 관리해야 합니다. 계정의 무단 양도, 타인 계정 사용 또는 서비스 운영 방해가 확인되면 이용이 제한될 수 있습니다. 이용자는 앱 설정 또는 계정 삭제 요청 페이지에서 언제든 계정 삭제를 요청할 수 있습니다.',
        links: [{ href: `${apiBaseUrl}/account-deletion`, label: '계정 삭제 요청' }],
      },
      {
        heading: '제4조 게시물과 후기',
        body: '이용자가 작성한 게시글, 댓글과 선수 후기의 책임은 작성자에게 있습니다. 불법 정보, 타인의 권리 침해, 욕설·혐오·도배·광고, 허위 정보 등은 숨김 또는 삭제될 수 있습니다. 이용자는 자신이 작성한 콘텐츠의 권리를 보유하며, 서비스 내 표시·저장·전달과 신고 처리 등 운영에 필요한 범위에서 엪모북에 비독점적 이용을 허용합니다. 삭제된 콘텐츠는 개인정보처리방침의 보관·삭제 기준에 따릅니다.',
      },
      {
        heading: '제5조 금지행위',
        body: '이용자는 다음 행위를 해서는 안 됩니다.\n• 동일·유사한 글의 과도한 등록이나 반복적인 상업성 광고 등 스팸성 활동\n• 타인의 저작권·상표권·개인정보 등 정당한 권리 침해\n• 보안 기능 우회, 비정상적인 서버 부하 유발 등 서비스 운영 방해\n• 운영자의 사전 허락 없이 봇·크롤러·매크로 등으로 정보를 대량 수집하거나 서비스에 지장을 주는 행위\n• 관련 법령 위반 또는 사회질서에 명백히 어긋나는 행위\n운영자는 위반의 성격과 정도에 따라 콘텐츠를 숨기거나 삭제하고, 서비스 이용을 일정 기간 또는 영구적으로 제한할 수 있습니다.',
      },
      {
        heading: '제6조 서비스 변경 및 책임',
        body: '운영상 또는 기술상의 필요에 따라 서비스의 전부 또는 일부가 변경·중단될 수 있습니다. 엪모북은 정보의 최신성과 완전성을 높이기 위해 노력하지만 이를 보증하지 않습니다. 이용자가 서비스 정보를 바탕으로 내린 게임 내 거래·선택 등으로 발생한 손해에 대한 책임은 관련 법령이 허용하는 범위에서 정하며, 엪모북의 고의 또는 중대한 과실로 인한 책임을 배제하지 않습니다.',
      },
      {
        heading: '제7조 약관 변경 및 문의',
        body: '관련 법령이나 서비스 변경에 따라 약관을 개정할 수 있으며, 중요한 변경 사항은 시행 전에 서비스 내에서 알립니다. 문의는 아래 온라인 문의 페이지로 보내주세요.',
        links: [{ href: `${apiBaseUrl}/support`, label: '운영자에게 문의' }],
      },
      {
        heading: '권리·제휴 안내',
        body: '엪모북은 EA 또는 NEXON의 공식 사이트나 제휴 서비스가 아닙니다. This app is not endorsed by or affiliated with EA or its licensors. 게임 관련 데이터와 이미지의 권리는 각 권리자에게 있습니다. 엪모북이 직접 작성한 분석 콘텐츠와 텍스트의 무단 복제·재배포를 금합니다. 이용자가 작성한 콘텐츠와 게임 원본 자료의 권리는 각각의 권리자에게 남습니다.',
      },
    ],
  },
  community: {
    title: '커뮤니티 운영정책',
    sections: [
      {
        heading: '작성 원칙',
        body: '비방·욕설·혐오 표현, 위협, 개인정보 노출, 불법 정보, 도배와 광고성 게시물을 작성할 수 없습니다. 선수와 경기에 대한 비판은 가능하지만 다른 이용자를 공격해서는 안 됩니다.',
      },
      {
        heading: '신고',
        body: '게시글 메뉴에서 게시글 또는 작성자를 신고할 수 있습니다. 신고 사유는 욕설·비방, 혐오·차별, 위협·개인정보 노출, 도배·광고, 불법·사기, 기타 중 선택합니다. 추가 설명을 입력할 수 있으며 최종 제출 전에는 신고되지 않습니다.',
      },
      {
        heading: '도배 제한',
        body: '글은 60초, 댓글은 10초, 새 후기는 30초 간격으로 작성할 수 있습니다. 시간당 글 10개, 댓글 60개, 새 후기 20개, 신고 30건까지 허용하며 같은 내용의 반복 등록을 제한합니다.',
      },
      {
        heading: '차단',
        body: '원하지 않는 사용자를 차단하면 해당 사용자의 게시글, 댓글과 선수 후기가 보이지 않습니다. 차단 목록은 더보기에서 관리할 수 있으며 차단 사실은 상대방에게 알리지 않습니다.',
      },
      {
        heading: '조치',
        body: '운영정책을 위반한 콘텐츠는 숨김 또는 삭제될 수 있고, 반복적이거나 중대한 위반 계정은 커뮤니티 이용이 제한될 수 있습니다.',
      },
    ],
  },
};

function resolveDocument(value: string | undefined): LegalDocument {
  return value === 'privacy' || value === 'terms' ? value : 'community';
}

export default function LegalDocumentScreen() {
  const params = useLocalSearchParams<{ document?: string }>();
  const document = DOCUMENTS[resolveDocument(params.document)];

  return (
    <SafeAreaView edges={['bottom']} style={styles.screen}>
      <Stack.Screen options={{ title: document.title }} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={styles.date}>시행일 {params.document === 'community' ? '2026. 9. 1.' : '2026. 10. 26.'} · 엪모북 운영자</Text>
        {document.intro ? <Text style={styles.intro}>{document.intro}</Text> : null}
        {document.sections.map((section) => (
          <View key={section.heading} style={styles.section}>
            <Text style={styles.heading}>{section.heading}</Text>
            <Text style={styles.body}>{section.body}</Text>
            {section.links?.map((link) => <Link accessibilityRole="link" href={link.href as ExternalPathString} key={link.href} style={styles.link}>{link.label}</Link>)}
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.background, flex: 1 },
  content: { padding: spacing.md, paddingBottom: 40 },
  date: { color: colors.textMuted, fontFamily: 'FCOAllSans-Regular', fontSize: 12, marginBottom: 8 },
  intro: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Regular', fontSize: 14, lineHeight: 23, marginBottom: 12 },
  section: { borderBottomColor: colors.border, borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: 17 },
  heading: { color: colors.text, fontFamily: 'FCOAllSans-Bold', fontSize: 17 },
  body: { color: colors.textSecondary, fontFamily: 'FCOAllSans-Regular', fontSize: 14, lineHeight: 23, marginTop: 8 },
  link: { color: colors.accent, fontFamily: 'FCOAllSans-Regular', fontSize: 14, lineHeight: 23, paddingVertical: 10, textDecorationLine: 'underline' },
});
