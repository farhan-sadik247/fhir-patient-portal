"""The lab tests we know: their names on reports, LOINC codes and units.

Add a test only after checking its code on https://loinc.org.
"""

from dataclasses import dataclass

LOINC = "http://loinc.org"


@dataclass(frozen=True)
class LabTest:
    code: str
    display: str
    # The unit we return. A result in another unit is not accepted: these
    # LOINC codes mean mg per dL, so 6.0 mmol/L would need another code.
    unit: str
    # How reports write the name, in lower case, with one space before a "(".
    aliases: tuple[str, ...]
    # Other ways to write the same unit, in lower case.
    unit_aliases: tuple[str, ...] = ()
    # Counted in whole cells, like 201,000. Only then is a comma surely not a
    # decimal comma.
    is_count: bool = False


LAB_TESTS = (
    LabTest(
        code="1558-6",
        display="Fasting glucose [Mass/volume] in Serum or Plasma",
        unit="mg/dL",
        # Not "blood sugar" alone: it may be a random one, which is not 1558-6.
        aliases=(
            "fbs",
            "fasting blood sugar",
            "fasting blood sugar (fbs)",
            "fasting blood glucose",
            "fasting plasma glucose",
            "fasting glucose",
            "glucose (fasting)",
            "glucose, fasting",
            "blood sugar (fasting)",
        ),
    ),
    LabTest(
        code="718-7",
        display="Hemoglobin [Mass/volume] in Blood",
        unit="g/dL",
        aliases=(
            "hb",
            "hgb",
            "hemoglobin",
            "haemoglobin",
            "hemoglobin (hb)",
            "haemoglobin (hb)",
        ),
        unit_aliases=("gm/dl",),
    ),
    LabTest(
        code="4548-4",
        display="Hemoglobin A1c/Hemoglobin.total in Blood",
        unit="%",
        aliases=(
            "hba1c",
            "hb a1c",
            "hemoglobin a1c",
            "haemoglobin a1c",
            "glycated hemoglobin (hba1c)",
            "glycated haemoglobin (hba1c)",
        ),
    ),
    LabTest(
        code="2093-3",
        display="Cholesterol [Mass/volume] in Serum or Plasma",
        unit="mg/dL",
        aliases=("total cholesterol", "cholesterol, total", "serum cholesterol"),
    ),
    LabTest(
        code="2085-9",
        display="Cholesterol in HDL [Mass/volume] in Serum or Plasma",
        unit="mg/dL",
        aliases=("hdl", "hdl cholesterol", "hdl-c"),
    ),
    LabTest(
        code="2571-8",
        display="Triglyceride [Mass/volume] in Serum or Plasma",
        unit="mg/dL",
        aliases=("triglyceride", "triglycerides", "serum triglycerides", "tg"),
    ),
    LabTest(
        code="2160-0",
        display="Creatinine [Mass/volume] in Serum or Plasma",
        unit="mg/dL",
        # Not "creatinine" alone: it may be a urine test.
        aliases=("serum creatinine", "s. creatinine", "creatinine (serum)"),
    ),
    LabTest(
        code="3016-3",
        display="Thyrotropin [Units/volume] in Serum or Plasma",
        unit="mIU/L",
        aliases=("tsh", "serum tsh", "thyroid stimulating hormone (tsh)"),
        # One micro-unit per mL is the same amount as one milli-unit per L.
        unit_aliases=("uiu/ml",),
    ),
    # Complete blood count (CBC). Hematocrit, PCT and PDW are missing on
    # purpose: we found no LOINC code that surely fits.
    LabTest(
        code="26464-8",
        display="Leukocytes [#/volume] in Blood",
        unit="/uL",
        aliases=(
            "wbc",
            "wbc count",
            "total wbc count",
            "white blood cells",
            "white blood cells (wbc)",
        ),
        unit_aliases=("/cumm", "/cu.mm", "/mm3"),
        is_count=True,
    ),
    LabTest(
        code="26453-1",
        display="Erythrocytes [#/volume] in Blood",
        unit="10*6/uL",
        aliases=(
            "rbc",
            "rbc count",
            "total rbc count",
            "red blood cells",
            "red blood cells (rbc)",
        ),
        unit_aliases=("m/ul", "million/ul", "million/cumm", "mill/cumm"),
    ),
    LabTest(
        code="26515-7",
        display="Platelets [#/volume] in Blood",
        unit="/uL",
        aliases=(
            "platelets",
            "platelet count",
            "total platelet count",
            "total platelet count (pc)",
        ),
        unit_aliases=("/cumm", "/cu.mm", "/mm3"),
        is_count=True,
    ),
    LabTest(
        code="26449-9",
        display="Eosinophils [#/volume] in Blood",
        unit="/uL",
        aliases=(
            "total cir. eosinophil count",
            "total cir. eosinophil count (tec)",
            "total circulating eosinophil count",
        ),
        unit_aliases=("/cumm", "/cu.mm", "/mm3"),
        is_count=True,
    ),
    LabTest(
        code="26511-6",
        display="Neutrophils/Leukocytes in Blood",
        unit="%",
        aliases=(
            "neutrophil",
            "neutrophils",
        ),
    ),
    LabTest(
        code="26478-8",
        display="Lymphocytes/Leukocytes in Blood",
        unit="%",
        aliases=(
            "lymphocyte",
            "lymphocytes",
        ),
    ),
    LabTest(
        code="26485-3",
        display="Monocytes/Leukocytes in Blood",
        unit="%",
        aliases=(
            "monocyte",
            "monocytes",
        ),
    ),
    LabTest(
        code="26450-7",
        display="Eosinophils/Leukocytes in Blood",
        unit="%",
        aliases=(
            "eosinophil",
            "eosinophils",
        ),
    ),
    LabTest(
        code="30180-4",
        display="Basophils/Leukocytes in Blood",
        unit="%",
        aliases=(
            "basophil",
            "basophils",
        ),
    ),
    LabTest(
        code="30428-7",
        display="MCV [Entitic mean volume] in Red Blood Cells",
        unit="fL",
        aliases=(
            "mcv",
        ),
    ),
    LabTest(
        code="28539-5",
        display="MCH [Entitic mass]",
        unit="pg",
        aliases=(
            "mch",
        ),
    ),
    LabTest(
        code="28540-3",
        display="MCHC [Entitic Mass/volume] in Red Blood Cells",
        unit="g/dL",
        aliases=(
            "mchc",
        ),
        unit_aliases=("gm/dl",),
    ),
    LabTest(
        code="30385-9",
        display="Erythrocyte [DistWidth] in Blood",
        unit="%",
        aliases=(
            "rdw",
            "rdw-cv",
        ),
    ),
    LabTest(
        code="28542-9",
        display="Platelet [Entitic mean volume] in Blood",
        unit="fL",
        aliases=(
            "mpv",
        ),
    ),
    LabTest(
        code="30341-2",
        display="Erythrocyte [Sedimentation Rate] in Blood",
        unit="mm/h",
        aliases=(
            "esr",
        ),
    ),
)

TEST_BY_ALIAS = {alias: test for test in LAB_TESTS for alias in test.aliases}


def same_unit(test: LabTest, unit: str) -> bool:
    """True if `unit` is another way to write the unit of this test."""
    # Two different characters look like the Greek letter mu (micro).
    written = unit.lower().replace("\u00b5", "u").replace("\u03bc", "u")
    return written == test.unit.lower() or written in test.unit_aliases
