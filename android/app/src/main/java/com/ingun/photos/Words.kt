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
)
