package com.fimobook.backend.squad;

public class SquadConflictException extends RuntimeException {
    public SquadConflictException() {
        super("다른 기기에서 스쿼드가 변경되었습니다. 최신 내용을 불러온 뒤 다시 저장해주세요.");
    }
}
