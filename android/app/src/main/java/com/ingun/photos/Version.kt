package com.ingun.photos

/** A version such as 1.2.0. */
data class Version(val major: Int, val minor: Int, val patch: Int) : Comparable<Version> {
    override fun compareTo(other: Version) = compareValuesBy(this, other, Version::major, Version::minor, Version::patch)
    override fun toString() = "$major.$minor.$patch"

    companion object {
        fun parse(s: String): Version? = Regex("""v?(\d{1,6})\.(\d{1,6})\.(\d{1,6})""").matchEntire(s.trim())?.groupValues?.let { Version(it[1].toInt(), it[2].toInt(), it[3].toInt()) }
    }
}

/** The parts of a CHANGELOG about versions after [from], up to [to]. Its headings end in the version, as in "# IngUn Photos 1.2.0". */
fun notesBetween(log: String, from: Version, to: Version): String {
    val parts = ArrayList<Pair<Version?, StringBuilder>>()
    for (line in log.lines()) {
        if (line.startsWith("# ")) parts.add(Version.parse(line.trim().substringAfterLast(' ')) to StringBuilder())
        else parts.lastOrNull()?.second?.append(line)?.append('\n')
    }
    val some = parts.filter { (v, _) -> v != null && v > from && v <= to }
    return some.joinToString("\n\n") { (v, text) -> (if (some.size > 1) "$v\n" else "") + text.trim() }
}

/** The checksum of [file] in the text that sha256sum writes; null if it is not listed. */
fun sumOf(sums: String, file: String): String? = Regex("^([0-9a-f]{64}) [ *]${Regex.escape(file)}\\s*$", RegexOption.MULTILINE).find(sums)?.groupValues?.get(1)
