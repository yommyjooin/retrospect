import { describe, expect, it } from "vitest";
import { acceptBubbleInput, bubbleLength, cleanBubble, fitBubble } from "./bubble-text";

describe("bubble-text", () => {
  it("cleans like the server", () => {
    expect(cleanBubble("  안녕   하세요 ")).toBe("안녕 하세요");
    expect(cleanBubble("ＡＢ")).toBe("AB");
  });
  it("counts code points of the cleaned text", () => {
    expect(bubbleLength("👍🏽")).toBe(2);
    expect(bubbleLength("  안녕  ")).toBe(2);
    expect(bubbleLength("\u{1F468}‍\u{1F469}‍\u{1F467}")).toBe(5);
  });
  it("fits to 20 code points", () => {
    expect([...fitBubble("가".repeat(30))]).toHaveLength(20);
    expect(fitBubble("👍".repeat(21))).toBe("👍".repeat(20));
    expect(fitBubble("짧은 말")).toBe("짧은 말");
  });
	it('does not take a typed character past 20 and keeps the previous value', () => {
		const full = 'a'.repeat(20);
		expect(acceptBubbleInput(full, 'a'.repeat(10) + 'b' + 'a'.repeat(10), false)).toBe(full);
		expect(acceptBubbleInput('가', '가나', false)).toBe('가나');
	});
	it('keeps the first 20 of a paste', () => {
		expect(acceptBubbleInput('', '가'.repeat(30), true)).toBe('가'.repeat(20));
	});
});
