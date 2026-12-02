package com.fimobook.backend.web;

import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;

@Controller
public class PublicPageController {

    @GetMapping("/")
    public String home() {
        return "forward:/legal/index.html";
    }

    @GetMapping("/privacy")
    public String privacy() {
        return "forward:/legal/privacy.html";
    }

    @GetMapping("/terms")
    public String terms() {
        return "forward:/legal/terms.html";
    }

    @GetMapping("/account-deletion")
    public String accountDeletion() {
        return "forward:/legal/account-deletion.html";
    }

    @GetMapping("/support")
    public String support() {
        return "forward:/legal/support.html";
    }
}
