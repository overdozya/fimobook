package com.fimobook.backend.tool;

import java.util.List;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/tools")
public class ToolController {

    private final PrimeExchangeService primeExchangeService;

    public ToolController(PrimeExchangeService primeExchangeService) {
        this.primeExchangeService = primeExchangeService;
    }

    @GetMapping("/prime-exchange")
    public List<PrimeExchangeEntry> primeExchange() {
        return primeExchangeService.entries();
    }
}
