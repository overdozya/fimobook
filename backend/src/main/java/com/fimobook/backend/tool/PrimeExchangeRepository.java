package com.fimobook.backend.tool;

import com.fimobook.backend.player.EvolutionRules;
import com.fimobook.backend.web.AssetUrlResolver;

import java.util.List;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
public class PrimeExchangeRepository {

    private final JdbcClient jdbcClient;
    private final AssetUrlResolver assetUrlResolver;

    public PrimeExchangeRepository(JdbcClient jdbcClient, AssetUrlResolver assetUrlResolver) {
        this.jdbcClient = jdbcClient;
        this.assetUrlResolver = assetUrlResolver;
    }

    public List<MarketPlayer> findMarketPlayers(List<Long> cids, int enhancementLevel) {
        if (cids.isEmpty()) return List.of();
        return jdbcClient.sql("""
                SELECT p.cid, p.player_name_kor,
                       p.overall_rating + :evolutionIncrease AS display_ovr,
                       p.primary_position, p.player_image_url, p.background_image_url,
                       COALESCE(cp.price, 0) AS selected_price
                  FROM players p
                  LEFT JOIN card_prices_current cp
                    ON cp.cid = p.cid AND cp.enhancement_level = :enhancementLevel
                 WHERE p.cid IN (:cids)
                   AND p.is_active = TRUE
                   AND p.is_tradeable = TRUE
                """)
                .param("cids", cids)
                .param("enhancementLevel", enhancementLevel)
                .param("evolutionIncrease", EvolutionRules.increase(enhancementLevel))
                .query((rs, rowNum) -> new MarketPlayer(
                        rs.getLong("cid"),
                        rs.getString("player_name_kor"),
                        rs.getInt("display_ovr"),
                        rs.getString("primary_position"),
                        assetUrlResolver.resolve(rs.getString("player_image_url")),
                        assetUrlResolver.resolve(rs.getString("background_image_url")),
                        rs.getLong("selected_price")))
                .list();
    }

    public record MarketPlayer(
            long cid,
            String playerName,
            int ovr,
            String position,
            String playerImage,
            String backgroundImage,
            long price) {
    }
}
