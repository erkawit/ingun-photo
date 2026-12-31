package com.ingun.photos

/** Text on a picture or a film; an emoji serves as a sticker. Places and sizes are parts of the picture's width and height. */
data class Words(
    val text: String,
    val x: Float = .5f,
    val y: Float = .5f,
    /** Height of a line, as a part of the picture's shorter side. */
    val size: Float = .09f,
    val turn: Float = 0f,
    val color: Int = -1,
    /** 0 for none. */
    val back: Int = 0,
    val outline: Int = 0,
    val shadow: Boolean = false,
    /** Which of the fonts in Draw.FONTS. */
    val font: Int = 0,
    val align: Int = 1,
    val alpha: Float = 1f,
    /** A picture shown in place of the text, such as a logo. */
    val picture: String = "",
    /** A second colour: the letters run from [color] at the top to this at the bottom. 0 for none. */
    val color2: Int = 0,
    /** A soft light around the letters. 0 for none. */
    val glow: Int = 0,
    /** Room between the letters, as a part of their size. */
    val spacing: Float = 0f,
    /** How thick the outline is; 1 is as it always was. */
    val thick: Float = 1f,
) {
    /** The same words in the look of [style]; where they are and how large stays. */
    fun styled(style: Words) = copy(
        color = style.color, color2 = style.color2, back = style.back, outline = style.outline, shadow = style.shadow,
        font = style.font, glow = style.glow, spacing = style.spacing, thick = style.thick, alpha = 1f,
    )

    companion object {
        /** Ready-made looks for words, with the fonts of [Draw.fonts] by number. */
        val STYLES = listOf(
            Words("", color = -1, outline = 0xFF000000.toInt(), font = 1),
            Words("", color = -1, glow = 0xFFFF4FA0.toInt(), font = 10),
            Words("", color = 0xFFE0FFFF.toInt(), glow = 0xFF2FB9E8.toInt(), font = 10),
            Words("", color = 0xFFFFCC1F.toInt(), color2 = 0xFFFF3B4E.toInt(), shadow = true, font = 9),
            Words("", color = 0xFF7FE7FF.toInt(), color2 = 0xFF2F80FF.toInt(), outline = -1, thick = .7f, font = 9),
            Words("", color = 0xFFFFF176.toInt(), color2 = 0xFFFF3B4E.toInt(), glow = 0xFFFF8A1F.toInt(), font = 9),
            Words("", color = 0xFFFFCC1F.toInt(), outline = 0xFF000000.toInt(), thick = 1.8f, shadow = true, font = 12),
            Words("", color = -1, shadow = true, font = 11),
            Words("", color = 0xFFFFE8A3.toInt(), color2 = 0xFFB8860B.toInt(), shadow = true, font = 14),
            Words("", color = 0xFFFF8A1F.toInt(), outline = 0xFF7A4B2A.toInt(), shadow = true, font = 13),
            Words("", color = 0xFF000000.toInt(), back = 0xFFFFCC1F.toInt(), font = 9),
            Words("", color = -1, back = 0xCC000000.toInt(), font = 1),
            Words("", color = 0x00FFFFFF, outline = -1, thick = 1.2f, font = 9),
            Words("", color = -1, spacing = .25f, shadow = true, font = 10),
            Words("", color = 0xFFFF4FA0.toInt(), outline = -1, thick = 1.6f, shadow = true, font = 12),
            Words("", color = 0xFF35D07F.toInt(), color2 = 0xFF2F80FF.toInt(), outline = 0xFF000000.toInt(), thick = 1.2f, font = 8),
        )
    }
}
