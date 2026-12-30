package com.enuvro.saltykmp.auth

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

class LoginIpLimitTest {
    private var time = 1_000L
    private fun limit(max: Int = 2, maxEntries: Int = 100) =
        LoginIpLimit(maxAttempts = max, windowMs = 1000L, maxEntries = maxEntries, now = { time })

    @Test
    fun refusesPastTheCapUntilTheWindowEnds() {
        val limit = limit()
        repeat(2) { assertNull(limit.tryAcquire("1.1.1.1")) }
        assertEquals(1L, limit.tryAcquire("1.1.1.1"))
        assertNull(limit.tryAcquire("2.2.2.2"), "another address is unaffected")
        // Refused attempts must not extend the window.
        time += 999
        assertNotNull(limit.tryAcquire("1.1.1.1"))
        time += 1
        assertNull(limit.tryAcquire("1.1.1.1"))
    }

    @Test
    fun refundReturnsOnlyOneAttempt() {
        val limit = limit()
        repeat(2) { limit.tryAcquire("1.1.1.1") }
        limit.refund("1.1.1.1")
        assertNull(limit.tryAcquire("1.1.1.1"))
        assertNotNull(limit.tryAcquire("1.1.1.1"))
    }

    @Test
    fun ipv6SharesOneCountPerSlash64() {
        val limit = limit()
        assertNull(limit.tryAcquire("2001:db8:0:1::1"))
        assertNull(limit.tryAcquire("2001:db8:0:1:ffff::2"))
        assertNotNull(limit.tryAcquire("2001:db8:0:1::3"))
        assertNull(limit.tryAcquire("2001:db8:0:2::1"))
    }

    @Test
    fun memoryStaysBoundedAndRefusalsSurviveShedding() {
        val limit = limit(maxEntries = 10)
        repeat(2) { limit.tryAcquire("1.1.1.1") }
        repeat(500) { limit.tryAcquire("10.0.${it / 256}.${it % 256}") }
        assertTrue(limit.size() <= 11)
        assertNotNull(limit.tryAcquire("1.1.1.1"))
    }
}
