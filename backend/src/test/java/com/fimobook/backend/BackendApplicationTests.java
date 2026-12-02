package com.fimobook.backend;

import com.fimobook.backend.player.SkillBoostCatalogService;
import com.fimobook.backend.tool.PrimeExchangeService;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

@SpringBootTest(properties = "fimo.price-refresh.enabled=false")
class BackendApplicationTests {

	// 두 서비스의 데이터 JSON은 저장소에 포함하지 않으므로 컨텍스트 검증에서만 대체한다.
	@MockitoBean
	private PrimeExchangeService primeExchangeService;

	@MockitoBean
	private SkillBoostCatalogService skillBoostCatalogService;

	@Test
	void contextLoads() {
	}

}
