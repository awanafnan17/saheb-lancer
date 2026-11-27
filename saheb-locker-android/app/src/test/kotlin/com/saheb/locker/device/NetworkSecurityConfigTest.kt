package com.saheb.locker.device

import org.junit.Assert.*
import org.junit.Test
import java.io.File
import javax.xml.parsers.DocumentBuilderFactory

class NetworkSecurityConfigTest {

    @Test
    fun testNetworkSecurityConfigConstraints() {
        // Locate the file relative to the project root
        val possiblePaths = listOf(
            "src/main/res/xml/network_security_config.xml",
            "app/src/main/res/xml/network_security_config.xml",
            "../app/src/main/res/xml/network_security_config.xml",
            "saheb-locker-android/app/src/main/res/xml/network_security_config.xml"
        )
        var file: File? = null
        for (path in possiblePaths) {
            val f = File(path)
            if (f.exists()) {
                file = f
                break
            }
        }

        assertNotNull("network_security_config.xml not found in any standard path", file)

        val dbf = DocumentBuilderFactory.newInstance()
        val db = dbf.newDocumentBuilder()
        val doc = db.parse(file)

        // 1. Verify cleartext is permitted false for base config
        val baseConfigNodes = doc.getElementsByTagName("base-config")
        assertTrue(baseConfigNodes.length > 0)
        val baseConfig = baseConfigNodes.item(0)
        val cleartextAttr = baseConfig.attributes.getNamedItem("cleartextTrafficPermitted")
        assertNotNull(cleartextAttr)
        assertEquals("false", cleartextAttr.nodeValue)

        // 2. Verify no dummy placeholder pins exist (Option B)
        val domainConfigNodes = doc.getElementsByTagName("domain-config")
        var placeholderPinsFound = false

        for (i in 0 until domainConfigNodes.length) {
            val domainConfig = domainConfigNodes.item(i)
            val children = domainConfig.childNodes
            for (j in 0 until children.length) {
                val node = children.item(j)
                if (node.nodeName == "pin-set") {
                    val pins = node.childNodes
                    for (k in 0 until pins.length) {
                        val pin = pins.item(k)
                        if (pin.nodeName == "pin") {
                            val text = pin.textContent
                            if (text.startsWith("AAAA") || text.startsWith("BBBB")) {
                                placeholderPinsFound = true
                            }
                        }
                    }
                }
            }
        }

        assertFalse("Production network configuration must not contain dummy placeholder pins", placeholderPinsFound)
    }
}
