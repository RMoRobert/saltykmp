package com.enuvro.saltykmp.auth

import java.net.Inet6Address
import java.net.InetAddress
import java.util.concurrent.ConcurrentHashMap

/**
 * Caps failed sign-ins per client address, whatever usernames they name.
 *
 * [LoginThrottle] and [AccountLockout] both have the username in their key, so one source trying a new
 * made-up username each time never trips either -- and every attempt costs a full bcrypt verify, which
 * makes that an unauthenticated way to pin the CPU (and to spray one password across many accounts).
 *
 * Attempts are counted BEFORE the verify, by [tryAcquire], and handed back by [refund] on success.
 * Counting afterwards would let a burst of parallel requests all pass the check while none had failed yet.
 *
 * The window is fixed: it opens at the first attempt and refused attempts don't extend it, so a
 * household behind one address is never shut out for longer than [windowMs].
 */
class LoginIpLimit(
    private val maxAttempts: Int = MAX_ATTEMPTS,
    private val windowMs: Long = WINDOW_MS,
    private val maxEntries: Int = MAX_ENTRIES,
    private val now: () -> Long = System::currentTimeMillis,
) {
    private data class Window(val attempts: Int, val endsAt: Long)

    private val windows = ConcurrentHashMap<String, Window>()

    /** Counts an attempt from [ip]. Null if it may proceed, otherwise the seconds until it may. */
    fun tryAcquire(ip: String): Long? {
        val ts = now()
        var retryAfterMs: Long? = null
        windows.compute(key(ip)) { _, existing ->
            when {
                existing == null || existing.endsAt <= ts -> Window(1, ts + windowMs)
                existing.attempts < maxAttempts -> existing.copy(attempts = existing.attempts + 1)
                else -> existing.also { retryAfterMs = it.endsAt - ts }
            }
        }
        pruneIfNeeded(ts)
        return retryAfterMs?.let { (it + 999) / 1000 }
    }

    /**
     * Returns the attempt a successful sign-in took. Only that one: clearing the whole count would let
     * anyone holding one valid account reset it at will while guessing at others.
     */
    fun refund(ip: String) {
        windows.computeIfPresent(key(ip)) { _, w -> if (w.attempts <= 1) null else w.copy(attempts = w.attempts - 1) }
    }

    /** Number of tracked addresses. Visible for tests asserting memory stays bounded under abuse. */
    internal fun size(): Int = windows.size

    private fun pruneIfNeeded(ts: Long) {
        if (windows.size <= maxEntries) return
        windows.entries.removeIf { it.value.endsAt <= ts }
        // Still over: shed the partial counts and keep the addresses actually being refused.
        if (windows.size > maxEntries) windows.entries.removeIf { it.value.attempts < maxAttempts }
    }

    /**
     * IPv6 is counted by /64: that is the smallest block a single customer is normally handed, so
     * counting full addresses would give one host 2^64 fresh allowances.
     */
    private fun key(ip: String): String {
        // Only a literal can contain ':', so this never turns into a DNS lookup.
        if (':' !in ip) return ip
        val address = runCatching { InetAddress.getByName(ip) }.getOrNull() ?: return ip
        // An IPv4-mapped address comes back as Inet4Address, i.e. the same key as its plain form.
        if (address !is Inet6Address) return address.hostAddress
        return address.address.take(8).joinToString(":", postfix = "::/64") { "%02x".format(it) }
    }

    companion object {
        /** Well above what a household's typos reach, given successful sign-ins are not counted. */
        const val MAX_ATTEMPTS = 30
        const val WINDOW_MS = 15 * 60 * 1000L
        private const val MAX_ENTRIES = 20_000
    }
}
