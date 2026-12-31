import numpy as np

from app.services.summarizer import select_mmr, split_sentences, synthesize_local_answer


def test_split_sentences_filters_noise():
    text = "Short.\n- Primary caregivers receive 20 weeks of paid parental leave.\nSecondary caregivers receive 8 weeks of paid leave."
    sents = split_sentences(text)
    assert len(sents) == 2
    assert sents[0].startswith("Primary caregivers")
    assert sents[1].startswith("Secondary caregivers")


def test_mmr_deduplicates_near_identical_sentences():
    # Sentence 0 and 1 are almost identical; sentence 2 is distinct and relevant.
    embs = np.array(
        [
            [1.0, 0.0],
            [0.99, 0.14],
            [0.0, 1.0],
        ],
        dtype=np.float32,
    )
    embs /= np.linalg.norm(embs, axis=1, keepdims=True)
    rel = np.array([0.95, 0.94, 0.85], dtype=np.float32)
    chosen = select_mmr(rel, embs, max_sentences=2, lambda_param=0.7, max_redundancy=0.88)
    assert chosen == [0, 2]


def test_synthesize_local_answer_returns_grounded_citations():
    chunks = [
        {
            "filename": "Handbook.pdf",
            "page_number": 2,
            "content": (
                "Full-time employees accrue 21 days of paid time off per year. "
                "A maximum of 10 unused PTO days may be carried over into the next calendar year. "
                "The office cafeteria serves lunch from 12:00 to 14:00."
            ),
        },
        {
            "filename": "Security.pdf",
            "page_number": 1,
            "content": "Passwords must be at least 14 characters long and require multi-factor authentication.",
        },
    ]
    ans, cited, ms = synthesize_local_answer("How many PTO days can carry over to next year?", chunks)
    assert "10 unused PTO days" in ans
    assert "[1]" in ans
    assert 1 in cited
    assert ms >= 0
